"""
pipeline/seo/generator.py

Generates YouTube SEO metadata for a given topic using Gemini.
Output is a structured JSON object saved to seo_output.json in the job dir.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

import google.generativeai as genai

from config import settings

log = logging.getLogger(__name__)

_PROMPT = """\
You are a world-class YouTube SEO strategist and viral content expert.

Generate comprehensive, platform-optimised YouTube metadata for the topic below.

Topic: {topic}

Return ONLY a valid JSON object — no markdown, no explanation, no extra text.

{{
  "titles": [
    "10 highly click-worthy YouTube titles",
    "Mix of: curiosity gap, how-to, listicle, controversy, and number-based",
    "Each under 70 characters",
    "..."
  ],
  "description": "A compelling YouTube description (400-500 characters). Hook in the first sentence. Include keywords naturally. End with a call to action.",
  "tags": [
    "30 relevant YouTube tags",
    "Mix of broad category tags and long-tail specific phrases",
    "No hashtags here — plain text only",
    "..."
  ],
  "hashtags": ["#Hashtag1", "#Hashtag2", "... 10 total"],
  "chapters": [
    "0:00 Introduction",
    "0:45 ...",
    "... 6-8 logical chapters with timestamps"
  ],
  "pinned_comment": "A pinned comment that drives engagement — ask a question or share a key insight",
  "thumbnail_ideas": [
    "3 specific thumbnail concepts describing layout, text overlay, colors, and subject"
  ],
  "keywords": [
    "10 primary SEO keywords ranked by search volume importance"
  ],
  "ctr_tips": [
    "3 specific, actionable CTR improvement tips tailored to this exact topic"
  ]
}}
"""


def generate_seo(topic: str, job_dir: Path) -> dict:
    """
    Generate SEO metadata for a topic.
    Returns the result dict and saves it to job_dir/seo_output.json.
    """
    out_path = job_dir / "seo_output.json"
    if out_path.exists():
        log.info("Cache hit — seo_output.json exists for job %s", job_dir.name)
        return json.loads(out_path.read_text(encoding="utf-8"))

    log.info("Generating SEO metadata for job %s — topic: %r", job_dir.name, topic[:60])

    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel(settings.GEMINI_MODEL)

    response = model.generate_content(
        _PROMPT.format(topic=topic),
        generation_config=genai.types.GenerationConfig(
            temperature=0.85,
            response_mime_type="application/json",
        ),
    )

    raw = response.text.strip()
    # Strip markdown code fences if the model wraps in ```json
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]

    result = json.loads(raw)
    out_path.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info("SEO metadata saved for job %s", job_dir.name)
    return result
