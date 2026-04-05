"""
Beehiiv publisher module.

Pushes the formatted HTML newsletter to Beehiiv as a draft (or publishes
immediately) via their REST API v2.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import aiohttp

from pipeline.config import (
    BEEHIIV_API_KEY,
    BEEHIIV_PUBLICATION_ID,
    MAX_RETRIES,
    RETRY_BACKOFF_BASE,
)

logger = logging.getLogger(__name__)

BEEHIIV_API_BASE = "https://api.beehiiv.com/v2"


async def publish_newsletter(
    subject: str,
    html_body: str,
    *,
    publish_immediately: bool = True,
) -> dict[str, Any]:
    """
    Create a post on Beehiiv via POST /publications/{pub_id}/posts.

    Args:
        subject: Email subject line.
        html_body: Full HTML content of the newsletter.
        publish_immediately: If True, the post goes live. If False, it's saved
                             as a draft for manual review.

    Returns:
        The Beehiiv API response body as a dict, or an error dict on failure.
    """
    if not BEEHIIV_API_KEY or not BEEHIIV_PUBLICATION_ID:
        msg = "BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID not set — skipping publish."
        logger.error(msg)
        return {"error": msg}

    url = f"{BEEHIIV_API_BASE}/publications/{BEEHIIV_PUBLICATION_ID}/posts"
    headers = {
        "Authorization": f"Bearer {BEEHIIV_API_KEY}",
        "Content-Type": "application/json",
    }

    # Beehiiv API v2 post creation payload
    payload: dict[str, Any] = {
        "post": {
            "title": subject,
            "subtitle": "AI-curated tech news from across the web",
            "status": "confirmed" if publish_immediately else "draft",
            "content_html": html_body,
        }
    }

    async with aiohttp.ClientSession() as session:
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                async with session.post(
                    url,
                    headers=headers,
                    json=payload,
                    timeout=aiohttp.ClientTimeout(total=30),
                ) as resp:
                    if resp.status == 429:
                        retry_after = float(
                            resp.headers.get("Retry-After", RETRY_BACKOFF_BASE**attempt)
                        )
                        logger.warning("Beehiiv rate limit hit. Sleeping %.1fs…", retry_after)
                        await asyncio.sleep(retry_after)
                        continue

                    body = await resp.json()

                    if resp.status >= 400:
                        logger.error(
                            "Beehiiv API error %d: %s", resp.status, body
                        )
                        if attempt < MAX_RETRIES:
                            await asyncio.sleep(RETRY_BACKOFF_BASE**attempt)
                            continue
                        return {"error": f"HTTP {resp.status}", "detail": body}

                    post_id = body.get("data", {}).get("id", "unknown")
                    status = "published" if publish_immediately else "drafted"
                    logger.info("Newsletter %s on Beehiiv (post_id=%s).", status, post_id)
                    return body

            except Exception as exc:
                wait = RETRY_BACKOFF_BASE**attempt
                logger.warning(
                    "Beehiiv publish attempt %d/%d failed (%s). Retrying in %.1fs…",
                    attempt,
                    MAX_RETRIES,
                    exc,
                    wait,
                )
                if attempt < MAX_RETRIES:
                    await asyncio.sleep(wait)

    logger.error("All publish attempts exhausted.")
    return {"error": "All publish attempts failed"}
