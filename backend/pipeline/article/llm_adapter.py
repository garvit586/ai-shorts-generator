"""
pipeline/article/llm_adapter.py

Converts an extracted article into the same content dict that pipeline/llm.py
produces — so the rest of the pipeline (TTS, images, compose) runs unchanged.
"""

from __future__ import annotations

import json
import logging
import re
import time
from pathlib import Path

import google.generativeai as genai

from config import settings
from pipeline.errors import PermanentError
from pipeline.llm import _validate  # reuse the same validation

log = logging.getLogger(__name__)

_SYSTEM_PROMPT = (
    "You are an expert YouTube Shorts scriptwriter. "
    "You convert blog articles and news stories into engaging short-form video scripts. "
    "Always respond with valid JSON only. No markdown, no explanation outside JSON."
)

_USER_PROMPT = """Convert this article into a YouTube Shorts video script.

Article title: {title}

Article content:
{text}

Language for script and narration: {language}
Tone: {tone}

Summarise the article's key insight in a punchy 60-90 word narration script, then generate 5 matching scene image prompts.

Generate a JSON object with exactly these keys:

{{
  "hook_line": "One punchy sentence (max 12 words) shown on screen for the first 2 seconds. Captures the article's main point and makes the viewer stop scrolling.",
  "script": "The full narration script (60-90 words). Summarises the article's key points. Spoken aloud by TTS. Warm, engaging, flows naturally. No stage directions or labels.",
  "scene_prompts": [
    "Scene 1: <detailed English image generation prompt, photorealistic or cinematic art style, portrait 1080x1920, no text in image>",
    "Scene 2: <detailed English image prompt>",
    "Scene 3: <detailed English image prompt>",
    "Scene 4: <detailed English image prompt>",
    "Scene 5: <detailed English image prompt>"
  ],
  "title": "YouTube video title (max 80 chars, SEO optimized, references the article topic)",
  "description": "YouTube description (150-200 words). Credit the original source. Include 3-5 relevant hashtags at the end.",
  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5", "tag6", "tag7", "tag8"]
}}

Rules for scene_prompts:
- Visually represent specific concepts or moments from the article
- Vary shots: wide establishing, close-up, abstract concept, emotional, dramatic
- Style: cinematic, high detail, professional photography or digital art
- Always end each prompt with: no text or letters in the image, portrait orientation

Respond with JSON only."""

# Truncate very long articles to stay within token limits
_MAX_ARTICLE_CHARS = 8000


def article_to_content(article: dict, job_dir: Path, language: str = "en", tone: str = "engaging") -> dict:
    """
    Convert an extracted article dict into a content dict.
    Caches to content.json (same as generate_content()).
    """
    cache = job_dir / "content.json"
    if cache.exists():
        log.info("Cache hit — loading content.json for article job %s", job_dir.name)
        return json.loads(cache.read_text(encoding="utf-8"))

    if not settings.GEMINI_API_KEY:
        raise PermanentError("GEMINI_API_KEY is not set in backend/.env")

    text = article["text"]
    if len(text) > _MAX_ARTICLE_CHARS:
        text = text[:_MAX_ARTICLE_CHARS] + "\n\n[Article truncated for length]"
        log.info("Article truncated to %d chars for job %s", _MAX_ARTICLE_CHARS, job_dir.name)

    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel(
        model_name=settings.GEMINI_MODEL,
        system_instruction=_SYSTEM_PROMPT,
    )

    prompt = _USER_PROMPT.format(
        title=article["title"],
        text=text,
        language=language,
        tone=tone,
    )

    content = _call_with_retry(model, prompt, article["title"])
    cache.write_text(json.dumps(content, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info("Saved content.json for article job %s", job_dir.name)
    return content


def _call_with_retry(model, prompt: str, title: str, retries: int = 3) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            response = model.generate_content(
                prompt,
                generation_config=genai.GenerationConfig(temperature=0.7),
            )
            return _parse(response.text, title)
        except Exception as exc:
            last_error = exc
            wait = 2 ** attempt
            log.warning("Gemini attempt %d/%d failed: %s — retrying in %ds", attempt, retries, exc, wait)
            time.sleep(wait)
    raise RuntimeError(f"Gemini failed after {retries} attempts for article: {title!r}") from last_error


def _parse(raw: str, title: str) -> dict:
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        log.error("JSON parse failed for article %r. Raw:\n%s", title, text[:500])
        raise
    _validate(data)
    return data
