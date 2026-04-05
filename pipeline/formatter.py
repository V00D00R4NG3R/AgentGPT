"""
HTML newsletter formatter.

Produces a clean, mobile-friendly HTML email body from summarised articles.
No external CSS frameworks — inline styles only for maximum email client
compatibility.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Inline-styled HTML template
# ---------------------------------------------------------------------------
_WRAPPER_OPEN = """\
<div style="max-width:600px;margin:0 auto;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;line-height:1.6;">
  <div style="background:linear-gradient(135deg,#0f0c29,#302b63,#24243e);padding:32px 24px;border-radius:12px 12px 0 0;">
    <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;">
      {title}
    </h1>
    <p style="margin:8px 0 0;color:#a0a0b0;font-size:14px;">
      {date} &middot; {count} stories curated by AI
    </p>
  </div>
  <div style="padding:24px;background:#ffffff;border:1px solid #e5e5e5;border-top:none;">
"""

_ARTICLE_BLOCK = """\
    <div style="margin-bottom:24px;padding-bottom:24px;border-bottom:1px solid #eee;">
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#6b7280;">
        {source}
      </p>
      <h2 style="margin:0 0 8px;font-size:18px;font-weight:600;">
        <a href="{url}" style="color:#111827;text-decoration:none;">{title}</a>
      </h2>
      <p style="margin:0;font-size:15px;color:#374151;">
        {summary}
      </p>
    </div>
"""

_WRAPPER_CLOSE = """\
    <div style="text-align:center;padding:16px 0 0;border-top:1px solid #eee;">
      <p style="margin:0;font-size:12px;color:#9ca3af;">
        Curated automatically from public RSS feeds. No humans were involved.
      </p>
    </div>
  </div>
</div>
"""


def format_newsletter(
    summaries: list[dict[str, Any]],
    subject_prefix: str = "Daily Tech Digest",
) -> tuple[str, str]:
    """
    Build the HTML body and subject line for the newsletter.

    Returns:
        (subject, html_body)
    """
    today = datetime.now(timezone.utc).strftime("%B %d, %Y")
    subject = f"{subject_prefix} — {today}"
    count = len(summaries)

    html_parts: list[str] = [
        _WRAPPER_OPEN.format(title=subject_prefix, date=today, count=count)
    ]

    for article in summaries:
        html_parts.append(
            _ARTICLE_BLOCK.format(
                source=article.get("source", "Unknown"),
                url=article.get("url", "#"),
                title=article.get("title", "Untitled"),
                summary=article.get("summary", ""),
            )
        )

    html_parts.append(_WRAPPER_CLOSE)
    html_body = "\n".join(html_parts)

    logger.info("Formatted newsletter: '%s' with %d stories.", subject, count)
    return subject, html_body
