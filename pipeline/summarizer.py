"""
LLM summarizer using the Groq free-tier API (OpenAI-compatible endpoint).

Each article is summarised individually with rate-limit-aware retry logic.
The Groq free tier allows ~30 requests/minute on Llama 3.3 70B, so we
process articles sequentially with minimal delay to stay well within limits.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import aiohttp

from pipeline.config import (
    GROQ_API_KEY,
    GROQ_API_URL,
    GROQ_MAX_TOKENS,
    GROQ_MODEL,
    GROQ_TEMPERATURE,
    MAX_RETRIES,
    MAX_STORIES_IN_NEWSLETTER,
    RETRY_BACKOFF_BASE,
)

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "You are a concise tech newsletter editor. "
    "Given an article title, source, and raw excerpt, produce a 2–3 sentence "
    "summary that is informative, neutral, and engaging. "
    "Do NOT use markdown. Output plain text only."
)


def _build_user_prompt(article: dict[str, Any]) -> str:
    return (
        f"Source: {article['source']}\n"
        f"Title: {article['title']}\n"
        f"Excerpt: {article['raw_summary']}\n\n"
        "Write a concise 2–3 sentence newsletter summary."
    )


async def _summarize_one(
    session: aiohttp.ClientSession,
    article: dict[str, Any],
) -> dict[str, Any]:
    """Call Groq API for a single article. Returns the article dict with a 'summary' key added."""
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": GROQ_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _build_user_prompt(article)},
        ],
        "max_tokens": GROQ_MAX_TOKENS,
        "temperature": GROQ_TEMPERATURE,
    }

    for attempt in range(1, MAX_RETRIES + 1):
        try:
            async with session.post(
                GROQ_API_URL,
                headers=headers,
                json=payload,
                timeout=aiohttp.ClientTimeout(total=60),
            ) as resp:
                # Handle rate limiting explicitly
                if resp.status == 429:
                    retry_after = float(resp.headers.get("Retry-After", RETRY_BACKOFF_BASE**attempt))
                    logger.warning("Rate limited. Sleeping %.1fs…", retry_after)
                    await asyncio.sleep(retry_after)
                    continue

                resp.raise_for_status()
                data = await resp.json()
                summary = data["choices"][0]["message"]["content"].strip()
                return {**article, "summary": summary}

        except Exception as exc:
            wait = RETRY_BACKOFF_BASE**attempt
            logger.warning(
                "Summarize attempt %d/%d for '%s' failed (%s). Retrying in %.1fs…",
                attempt,
                MAX_RETRIES,
                article["title"][:50],
                exc,
                wait,
            )
            if attempt < MAX_RETRIES:
                await asyncio.sleep(wait)

    # Fallback: use the raw excerpt if all attempts fail
    logger.error("Summarization failed for '%s' — using raw excerpt.", article["title"])
    return {**article, "summary": article["raw_summary"][:200]}


async def summarize_articles(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Summarize the top N articles sequentially to respect Groq free-tier rate limits.

    Articles are processed one at a time with a small inter-request delay.
    """
    top_articles = articles[:MAX_STORIES_IN_NEWSLETTER]
    logger.info("Summarizing %d articles via Groq (%s)…", len(top_articles), GROQ_MODEL)

    if not GROQ_API_KEY:
        logger.error("GROQ_API_KEY not set — returning raw excerpts as summaries.")
        return [{**a, "summary": a["raw_summary"][:200]} for a in top_articles]

    summaries: list[dict[str, Any]] = []

    async with aiohttp.ClientSession() as session:
        for article in top_articles:
            result = await _summarize_one(session, article)
            summaries.append(result)
            # Small delay between requests to stay comfortably under rate limits
            await asyncio.sleep(1.0)

    logger.info("Summarization complete: %d articles processed.", len(summaries))
    return summaries
