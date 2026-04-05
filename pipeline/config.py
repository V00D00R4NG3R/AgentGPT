"""
Pipeline configuration — all tunables in one place.

Secrets are read from environment variables (set via GitHub Actions secrets).
RSS feeds and editorial parameters live here as plain data.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Secrets (injected by GitHub Actions)
# ---------------------------------------------------------------------------
GROQ_API_KEY: str = os.environ.get("GROQ_API_KEY", "")
BEEHIIV_API_KEY: str = os.environ.get("BEEHIIV_API_KEY", "")
BEEHIIV_PUBLICATION_ID: str = os.environ.get("BEEHIIV_PUBLICATION_ID", "")

# ---------------------------------------------------------------------------
# RSS feed registry — add / remove feeds here
# ---------------------------------------------------------------------------
RSS_FEEDS: list[dict[str, str]] = [
    {"name": "TechCrunch",       "url": "https://techcrunch.com/feed/"},
    {"name": "The Verge",        "url": "https://www.theverge.com/rss/index.xml"},
    {"name": "Ars Technica",     "url": "https://feeds.arstechnica.com/arstechnica/index"},
    {"name": "Hacker News Best", "url": "https://hnrss.org/best"},
    {"name": "MIT Tech Review",  "url": "https://www.technologyreview.com/feed/"},
]

# ---------------------------------------------------------------------------
# Fetcher settings
# ---------------------------------------------------------------------------
MAX_ARTICLES_PER_FEED: int = 5
FETCH_TIMEOUT_SECONDS: int = 30

# ---------------------------------------------------------------------------
# LLM settings (Groq free tier)
# ---------------------------------------------------------------------------
GROQ_MODEL: str = "llama-3.3-70b-versatile"
GROQ_API_URL: str = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MAX_TOKENS: int = 1024
GROQ_TEMPERATURE: float = 0.4

# ---------------------------------------------------------------------------
# Retry / back-off
# ---------------------------------------------------------------------------
MAX_RETRIES: int = 3
RETRY_BACKOFF_BASE: float = 2.0  # seconds — exponential: 2, 4, 8 …

# ---------------------------------------------------------------------------
# Newsletter editorial
# ---------------------------------------------------------------------------
NEWSLETTER_SUBJECT_PREFIX: str = "Daily Tech Digest"
MAX_STORIES_IN_NEWSLETTER: int = 8


@dataclass
class PipelineResult:
    """Carrier object that moves through the pipeline stages."""

    articles: list[dict] = field(default_factory=list)
    summaries: list[dict] = field(default_factory=list)
    html_body: str = ""
    published: bool = False
    post_id: str = ""
