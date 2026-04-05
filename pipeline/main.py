"""
Newsletter pipeline orchestrator.

Execution flow:
    1. FETCH   — parallel RSS ingestion (asyncio.gather across all feeds)
    2. SUMMARIZE — sequential LLM calls via Groq free tier (rate-limit aware)
    3. FORMAT  — build inline-styled HTML email body
    4. PUBLISH — push to Beehiiv via REST API

Each phase is decoupled into its own module. This file wires them together
and provides the single entry point that GitHub Actions invokes.
"""

from __future__ import annotations

import asyncio
import logging
import sys
from datetime import datetime, timezone

from pipeline.config import (
    BEEHIIV_API_KEY,
    GROQ_API_KEY,
    NEWSLETTER_SUBJECT_PREFIX,
    PipelineResult,
)
from pipeline.fetcher import fetch_all_feeds
from pipeline.formatter import format_newsletter
from pipeline.publisher import publish_newsletter
from pipeline.summarizer import summarize_articles

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)


async def run_pipeline() -> PipelineResult:
    """Execute the full fetch → summarize → format → publish pipeline."""
    result = PipelineResult()
    start = datetime.now(timezone.utc)

    # ------------------------------------------------------------------
    # Phase 1: Parallel RSS fetch
    # ------------------------------------------------------------------
    logger.info("=" * 60)
    logger.info("PHASE 1: Fetching RSS feeds in parallel…")
    logger.info("=" * 60)

    result.articles = await fetch_all_feeds()

    if not result.articles:
        logger.error("No articles fetched from any feed. Aborting pipeline.")
        return result

    logger.info("Collected %d articles total.", len(result.articles))

    # ------------------------------------------------------------------
    # Phase 2: LLM summarization (sequential, rate-limit aware)
    # ------------------------------------------------------------------
    logger.info("=" * 60)
    logger.info("PHASE 2: Summarizing top articles via Groq…")
    logger.info("=" * 60)

    result.summaries = await summarize_articles(result.articles)

    if not result.summaries:
        logger.error("Summarization produced zero results. Aborting pipeline.")
        return result

    # ------------------------------------------------------------------
    # Phase 3: Format HTML newsletter
    # ------------------------------------------------------------------
    logger.info("=" * 60)
    logger.info("PHASE 3: Formatting newsletter HTML…")
    logger.info("=" * 60)

    subject, html_body = format_newsletter(
        result.summaries,
        subject_prefix=NEWSLETTER_SUBJECT_PREFIX,
    )
    result.html_body = html_body

    # ------------------------------------------------------------------
    # Phase 4: Publish to Beehiiv
    # ------------------------------------------------------------------
    logger.info("=" * 60)
    logger.info("PHASE 4: Publishing to Beehiiv…")
    logger.info("=" * 60)

    response = await publish_newsletter(subject, html_body)

    if "error" not in response:
        result.published = True
        result.post_id = response.get("data", {}).get("id", "")
        logger.info("Successfully published post %s.", result.post_id)
    else:
        logger.error("Publish failed: %s", response)

    # ------------------------------------------------------------------
    # Done
    # ------------------------------------------------------------------
    elapsed = (datetime.now(timezone.utc) - start).total_seconds()
    logger.info("=" * 60)
    logger.info(
        "Pipeline complete in %.1fs — published=%s, articles=%d, summaries=%d",
        elapsed,
        result.published,
        len(result.articles),
        len(result.summaries),
    )
    logger.info("=" * 60)

    return result


def main() -> None:
    """Synchronous entry point for `python -m pipeline.main`."""
    logger.info("Starting newsletter pipeline…")

    # Pre-flight checks
    missing: list[str] = []
    if not GROQ_API_KEY:
        missing.append("GROQ_API_KEY")
    if not BEEHIIV_API_KEY:
        missing.append("BEEHIIV_API_KEY")

    if missing:
        logger.warning(
            "Missing environment variables: %s. "
            "Pipeline will run but some phases may be skipped.",
            ", ".join(missing),
        )

    result = asyncio.run(run_pipeline())

    if not result.published and result.articles:
        logger.error("Pipeline ran but failed to publish. Exiting with error.")
        sys.exit(1)
    elif not result.articles:
        logger.error("Pipeline could not fetch any articles. Exiting with error.")
        sys.exit(1)

    logger.info("Done. Exiting cleanly.")


if __name__ == "__main__":
    main()
