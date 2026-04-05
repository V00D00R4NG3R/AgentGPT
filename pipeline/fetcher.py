"""
Parallel RSS fetcher using asyncio + aiohttp.

Each feed is fetched concurrently via asyncio.gather.  Individual feed
failures are logged and skipped — the pipeline continues with whatever
data it collected.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from html import unescape
from typing import Any

import aiohttp
import feedparser

from pipeline.config import (
    FETCH_TIMEOUT_SECONDS,
    MAX_ARTICLES_PER_FEED,
    MAX_RETRIES,
    RETRY_BACKOFF_BASE,
    RSS_FEEDS,
)

logger = logging.getLogger(__name__)


def _clean_text(raw: str) -> str:
    """Strip HTML tags and decode entities for plain-text summaries."""
    import re

    text = re.sub(r"<[^>]+>", "", raw)
    return unescape(text).strip()


def _parse_feed(raw_bytes: bytes, feed_name: str) -> list[dict[str, Any]]:
    """Parse raw feed bytes into a list of normalised article dicts."""
    parsed = feedparser.parse(raw_bytes)
    articles: list[dict[str, Any]] = []

    for entry in parsed.entries[:MAX_ARTICLES_PER_FEED]:
        published = ""
        if hasattr(entry, "published_parsed") and entry.published_parsed:
            published = datetime(*entry.published_parsed[:6], tzinfo=timezone.utc).isoformat()

        summary_raw = getattr(entry, "summary", "") or getattr(entry, "description", "")
        articles.append(
            {
                "source": feed_name,
                "title": getattr(entry, "title", "Untitled"),
                "url": getattr(entry, "link", ""),
                "published": published,
                "raw_summary": _clean_text(summary_raw)[:500],
            }
        )

    return articles


async def _fetch_single_feed(
    session: aiohttp.ClientSession,
    feed: dict[str, str],
) -> list[dict[str, Any]]:
    """Fetch a single RSS feed with retries and exponential back-off."""
    url = feed["url"]
    name = feed["name"]

    for attempt in range(1, MAX_RETRIES + 1):
        try:
            async with session.get(
                url,
                timeout=aiohttp.ClientTimeout(total=FETCH_TIMEOUT_SECONDS),
            ) as resp:
                resp.raise_for_status()
                body = await resp.read()
                articles = _parse_feed(body, name)
                logger.info("Fetched %d articles from %s", len(articles), name)
                return articles
        except Exception as exc:
            wait = RETRY_BACKOFF_BASE**attempt
            logger.warning(
                "Attempt %d/%d for %s failed (%s). Retrying in %.1fs…",
                attempt,
                MAX_RETRIES,
                name,
                exc,
                wait,
            )
            if attempt < MAX_RETRIES:
                await asyncio.sleep(wait)

    logger.error("All %d attempts for %s exhausted — skipping.", MAX_RETRIES, name)
    return []


async def fetch_all_feeds() -> list[dict[str, Any]]:
    """Fetch every configured RSS feed in parallel. Returns a flat article list."""
    async with aiohttp.ClientSession(
        headers={"User-Agent": "NewsletterBot/1.0 (GitHub Actions)"}
    ) as session:
        tasks = [_fetch_single_feed(session, feed) for feed in RSS_FEEDS]
        results = await asyncio.gather(*tasks)

    # Flatten and sort by freshness (newest first)
    all_articles: list[dict[str, Any]] = []
    for batch in results:
        all_articles.extend(batch)

    all_articles.sort(key=lambda a: a.get("published", ""), reverse=True)
    logger.info("Total articles collected: %d", len(all_articles))
    return all_articles
