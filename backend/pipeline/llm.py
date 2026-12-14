"""
pipeline/llm.py

Calls Gemini 2.5 Flash to generate video content for any topic:
  - hook_line  : punchy opening line shown on screen
  - script     : narration script for TTS (30-60s spoken)
  - scene_prompts : 5 image generation prompts
  - title/description/tags : YouTube metadata

Adapted from video_generator/pipeline/llm/gemini.py — made topic-generic.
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

log = logging.getLogger(__name__)

_SYSTEM_PROMPT = (
    "You are an expert YouTube Shorts scriptwriter and content creator. "
    "You create highly engaging, viral short-form video content on any topic. "
    "Always respond with valid JSON only. No markdown, no explanation outside JSON."
)

_USER_PROMPT = """Create a YouTube Shorts video script about this topic: "{topic}"

Language for script and narration: {language}
Tone: {tone}

Generate a JSON object with exactly these keys:

{{
  "hook_line": "One punchy sentence (max 12 words) shown on screen for the first 2 seconds. Must make the viewer stop scrolling immediately.",
  "script": "The full narration script (60-90 words). Spoken aloud by TTS. Warm, engaging, flows naturally. No stage directions or labels.",
  "scene_prompts": [
    "Scene 1: <detailed English image generation prompt, photorealistic or cinematic art style, portrait 1080x1920, no text in image>",
    "Scene 2: <detailed English image prompt>",
    "Scene 3: <detailed English image prompt>",
    "Scene 4: <detailed English image prompt>",
    "Scene 5: <detailed English image prompt>"
  ],
  "title": "YouTube video title (max 80 chars, SEO optimized, includes topic keywords)",
  "description": "YouTube description (150-200 words). Include 3-5 relevant hashtags at the end.",
  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5", "tag6", "tag7", "tag8"]
}}

Rules for scene_prompts:
- Each scene must visually represent a specific moment or concept from the script
- Vary shots: wide establishing, close-up, abstract concept, emotional moment, dramatic
- Style: cinematic, high detail, professional photography or digital art
- Always end each prompt with: no text or letters in the image, portrait orientation
- Make scenes progressively build the story of the script

Respond with JSON only."""


def generate_content(topic: str, job_dir: Path, language: str = "en", tone: str = "engaging") -> dict:
    """
    Generate script + scene prompts + metadata for a topic.
    Caches result to content.json in job_dir.
    Returns the parsed dict.
    """
    cache = job_dir / "content.json"
    if cache.exists():
        log.info("Cache hit — loading content.json from %s", job_dir.name)
        return json.loads(cache.read_text(encoding="utf-8"))

    if not settings.GEMINI_API_KEY:
        raise PermanentError("GEMINI_API_KEY is not set in backend/.env")

    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel(
        model_name=settings.GEMINI_MODEL,
        system_instruction=_SYSTEM_PROMPT,
    )

    prompt = _USER_PROMPT.format(topic=topic, language=language, tone=tone)
    content = _call_with_retry(model, prompt, topic)

    cache.write_text(json.dumps(content, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info("Saved content.json for job %s", job_dir.name)
    return content


def _call_with_retry(model, prompt: str, topic: str, retries: int = 3) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            response = model.generate_content(
                prompt,
                generation_config=genai.GenerationConfig(temperature=0.7),
            )
            return _parse(response.text, topic)
        except Exception as exc:
            last_error = exc
            wait = 2 ** attempt
            log.warning("Gemini attempt %d/%d failed: %s — retrying in %ds", attempt, retries, exc, wait)
            time.sleep(wait)
    raise RuntimeError(f"Gemini failed after {retries} attempts for topic: {topic!r}") from last_error


def _parse(raw: str, topic: str) -> dict:
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        log.error("JSON parse failed for topic %r at char %d. Raw (%d chars):\n%s",
                  topic, exc.pos, len(text), text[:500])
        raise
    _validate(data)
    return data


def _validate(data: dict) -> None:
    required = {"hook_line", "script", "scene_prompts", "title", "description", "tags"}
    missing = required - set(data.keys())
    if missing:
        raise ValueError(f"Gemini response missing keys: {missing}")
    if len(data.get("scene_prompts", [])) < 5:
        raise ValueError(f"Expected 5 scene_prompts, got {len(data.get('scene_prompts', []))}")
