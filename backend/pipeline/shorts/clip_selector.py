"""
pipeline/shorts/clip_selector.py

Uses Gemini to analyse a YouTube transcript and select the best N viral moments.
Returns a list of clip specs with timestamps, hook text, titles and hashtags.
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
    "You are a viral content strategist and YouTube Shorts expert. "
    "You identify the most engaging, shareable moments in video transcripts. "
    "Always respond with valid JSON only. No markdown, no extra text."
)

_USER_PROMPT = """Analyse this YouTube video transcript and select the {count} most viral-worthy moments to turn into standalone Shorts.

Video title: {title}
Video duration: {duration_str}
Max clip duration: {max_dur}s

Transcript (with timestamps):
{transcript}

For each selected moment, the clip must:
- Be completely self-contained (viewer needs no prior context)
- Have a strong opening hook (the first 3 seconds must grab attention)
- Be between 15 and {max_dur} seconds long
- Contain a complete thought, story beat, or insight
- Work without watching the full video

Return a JSON array with up to {count} objects. Only include moments that are genuinely viral-worthy. If the video does not have enough good moments, return fewer — quality over quantity:

[
  {{
    "start_sec": <float — start time in seconds>,
    "end_sec": <float — end time in seconds, max {max_dur}s after start>,
    "hook_text": "<punchy 6-10 word hook shown as text overlay at the start>",
    "title": "<YouTube Shorts title for this clip, max 60 chars>",
    "hashtags": ["#Tag1", "#Tag2", "#Tag3", "#Tag4", "#Tag5"],
    "reason": "<one sentence: why this moment is viral-worthy>"
  }},
  ...
]

Rules:
- Clips must NOT overlap in time
- start_sec must match a real timestamp in the transcript
- end_sec must be start_sec + 15 to {max_dur}
- CRITICAL: end_sec must be strictly less than {duration_sec} (the total video length). Never exceed the video duration.
- CRITICAL: start_sec must be at least 60 seconds into the video to skip intros/ads
- CRITICAL: start_sec must be at least 30 seconds before the video ends to skip outros/credits
- Pick moments spread throughout the video, not all from the same section
- Prioritise: surprising facts, strong opinions, emotional moments, actionable tips, controversy

Respond with JSON array only."""


def select_viral_moments(
    title: str,
    transcript_timed: str,
    duration: float,
    count: int = 3,
    max_clip_dur: int = 60,
    job_dir: Path | None = None,
) -> list[dict]:
    """
    Identify the best viral moments in the transcript.
    Returns list of clip specs: [{start_sec, end_sec, hook_text, title, hashtags, reason}]
    Caches result to clip_selections.json.
    """
    if job_dir:
        cache = job_dir / "clip_selections.json"
        if cache.exists():
            log.info("Cache hit — clip_selections.json for %s", job_dir.name)
            return json.loads(cache.read_text(encoding="utf-8"))

    if not settings.GEMINI_API_KEY:
        raise PermanentError("GEMINI_API_KEY is not set in backend/.env")

    m, s = divmod(int(duration), 60)
    duration_str = f"{m}m {s}s"

    # Truncate transcript to fit token limits (~10k chars)
    if len(transcript_timed) > 10000:
        transcript_timed = transcript_timed[:10000] + "\n[transcript truncated]"

    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel(
        model_name=settings.GEMINI_MODEL,
        system_instruction=_SYSTEM_PROMPT,
    )

    prompt = _USER_PROMPT.format(
        count=count,
        title=title,
        duration_str=duration_str,
        duration_sec=int(duration),
        max_dur=max_clip_dur,
        transcript=transcript_timed,
    )

    selections = _call_with_retry(model, prompt, count)

    # Validate and clamp all timestamps against actual video duration
    valid = []
    for sel in selections:
        start = float(sel["start_sec"])
        end = float(sel["end_sec"])

        # Drop clips that start beyond the video or in the last 30s (outro)
        if start >= duration - 30:
            log.warning("Dropping clip starting at %.0fs — too close to video end (%.0fs)", start, duration)
            continue

        # Clamp end to video duration
        if end > duration:
            log.warning("Clamping clip end from %.0fs to %.0fs (video duration)", end, duration)
            end = duration

        # Enforce max clip duration
        if end - start > max_clip_dur:
            end = start + max_clip_dur

        # Drop clips that are too short after clamping
        if end - start < 10:
            log.warning("Dropping clip %.0fs–%.0fs — too short after clamping", start, end)
            continue

        sel["start_sec"] = start
        sel["end_sec"] = end
        valid.append(sel)

    selections = valid

    if job_dir:
        cache.write_text(json.dumps(selections, indent=2, ensure_ascii=False), encoding="utf-8")

    log.info("Selected %d viral moments", len(selections))
    return selections


def _call_with_retry(model, prompt: str, count: int, retries: int = 3) -> list[dict]:
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            response = model.generate_content(
                prompt,
                generation_config=genai.GenerationConfig(temperature=0.6),
            )
            return _parse(response.text, count)
        except Exception as exc:
            last_error = exc
            wait = 2 ** attempt
            log.warning("Gemini attempt %d/%d failed: %s — retrying in %ds", attempt, retries, exc, wait)
            time.sleep(wait)
    raise RuntimeError(f"Gemini failed after {retries} attempts") from last_error


def _parse(raw: str, count: int) -> list[dict]:
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    data = json.loads(text)
    if not isinstance(data, list):
        raise ValueError(f"Expected JSON array, got {type(data)}")
    required = {"start_sec", "end_sec", "hook_text", "title", "hashtags"}
    for item in data:
        missing = required - set(item.keys())
        if missing:
            raise ValueError(f"Clip selection missing keys: {missing}")
    return data[:count]
