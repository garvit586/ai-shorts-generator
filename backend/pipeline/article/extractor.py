"""
pipeline/article/extractor.py

Fetches a URL and extracts clean article text using trafilatura.
Returns a dict with title, text, url.
Raises ArticleExtractionError if the page cannot be read.
"""

from __future__ import annotations

import logging

import trafilatura
import requests

from pipeline.errors import PermanentError

log = logging.getLogger(__name__)

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    )
}
_MIN_TEXT_LENGTH = 200


class ArticleExtractionError(Exception):
    pass


class ArticleUnreadableError(ArticleExtractionError, PermanentError):
    """The page loaded but has no extractable article — retrying won't help."""


def extract_article(url: str) -> dict:
    """
    Fetch and extract article from URL.
    Returns {"title": str, "text": str, "url": str}.
    Raises ArticleExtractionError on failure.
    """
    log.info("Fetching article from %s", url)

    try:
        resp = requests.get(url, headers=_HEADERS, timeout=20)
        resp.raise_for_status()
        html = resp.text
    except requests.RequestException as exc:
        raise ArticleExtractionError(f"Failed to fetch URL: {exc}") from exc

    # Extract with trafilatura — include_tables=False keeps it clean
    result = trafilatura.extract(
        html,
        include_tables=False,
        include_comments=False,
        no_fallback=False,
    )

    if not result or len(result.strip()) < _MIN_TEXT_LENGTH:
        raise ArticleUnreadableError(
            "Could not extract article content from this URL. "
            "The site may block scrapers or require JavaScript."
        )

    # Try to get metadata for a title
    meta = trafilatura.extract_metadata(html)
    title = (meta.title if meta and meta.title else None) or _title_from_url(url)

    text = result.strip()
    log.info("Extracted %d chars from %s (title: %r)", len(text), url, title)
    return {"title": title, "text": text, "url": url}


def _title_from_url(url: str) -> str:
    """Derive a rough title from the URL slug as a fallback."""
    try:
        path = url.rstrip("/").split("/")[-1]
        path = path.split("?")[0].split("#")[0]
        slug = path.replace("-", " ").replace("_", " ")
        return slug.title() or "Article"
    except Exception:
        return "Article"
