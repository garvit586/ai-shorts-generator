"""
pipeline/tts.py

Generates voiceover audio from script text using edge-tts (free, no API key).
Adapted from ai-youtube-shorts-automation/modules/voice_generator.py
"""

from __future__ import annotations

import asyncio
import logging
import subprocess
import time
from pathlib import Path

from config import settings

log = logging.getLogger(__name__)


async def _generate_async(text: str, output_path: str, voice: str) -> None:
    import edge_tts
    communicate = edge_tts.Communicate(text, voice)
    await communicate.save(output_path)


def generate_voice(script: str, job_dir: Path, voice: str | None = None) -> Path:
    """
    Generate voiceover from script. Returns path to the saved MP3.
    Saves to job_dir/voiceover.mp3.
    """
    voice = voice or settings.DEFAULT_VOICE
    output_path = job_dir / "voiceover.mp3"

    if output_path.exists() and output_path.stat().st_size > 1024:
        log.info("Cache hit — voiceover.mp3 exists for job %s", job_dir.name)
        return output_path
    if output_path.exists():
        log.warning("Stale/corrupt voiceover.mp3 for job %s — regenerating", job_dir.name)
        output_path.unlink()

    log.info("Generating voice (%s) for job %s — %d words", voice, job_dir.name, len(script.split()))

    last_err: Exception | None = None
    for attempt in range(1, 4):
        try:
            try:
                asyncio.run(_generate_async(script, str(output_path), voice))
            except RuntimeError:
                loop = asyncio.new_event_loop()
                loop.run_until_complete(_generate_async(script, str(output_path), voice))
                loop.close()

            if output_path.exists() and output_path.stat().st_size > 1024:
                break  # success
            if output_path.exists():
                output_path.unlink()
        except Exception as exc:
            last_err = exc
            wait = 5 * attempt
            log.warning("TTS attempt %d/3 failed (%s) — retrying in %ds", attempt, exc, wait)
            if output_path.exists():
                output_path.unlink()
            time.sleep(wait)
    else:
        raise RuntimeError(f"edge-tts failed after 3 attempts: {last_err}")

    if not output_path.exists():
        raise RuntimeError(f"edge-tts produced no output for job {job_dir.name}")

    duration = probe_duration(output_path)
    log.info("Voice saved: %.1fs — %s", duration, output_path.name)
    return output_path


def probe_duration(path: Path) -> float:
    """Return audio duration in seconds using ffprobe."""
    try:
        result = subprocess.run(
            [
                settings.FFPROBE_PATH,
                "-v", "quiet",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(path),
            ],
            capture_output=True, text=True, timeout=15,
        )
        return float(result.stdout.strip())
    except Exception:
        return 0.0
