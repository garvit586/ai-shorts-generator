"""
worker/runner.py

Runs a single job end-to-end through the pipeline.
Called by pool.py in a separate thread.
"""

from __future__ import annotations

import logging
import signal
import threading
from pathlib import Path

from config import settings
from db.queue import mark_done, mark_failed, update_status
from notifications import notify_job_done, notify_job_failed
from pipeline.article.extractor import extract_article
from pipeline.article.llm_adapter import article_to_content
from pipeline.shorts.downloader import get_video_info, download_video, get_transcript, transcript_to_timed_text
from pipeline.shorts.clip_selector import select_viral_moments
from pipeline.shorts.clip_generator import generate_clip
from pipeline.composer import compose_video
from pipeline.errors import PermanentError
from pipeline.image import generate_images
from pipeline.llm import generate_content
from pipeline.seo.generator import generate_seo
from pipeline.tts import generate_voice
from pipeline.upload import upload_to_youtube
from storage import cleanup_tmp, get_job_dir

log = logging.getLogger(__name__)


def run_job(job) -> None:
    """Dispatch to the correct runner based on job_type."""
    job_type = getattr(job, "job_type", "video") or "video"
    if job_type == "seo":
        _run_seo(job)
    elif job_type == "article":
        _run_article(job)
    elif job_type == "shorts":
        _run_shorts(job)
    else:
        _run_video(job)


def _run_seo(job) -> None:
    """SEO metadata generation — single LLM call, no media pipeline."""
    job_id = job.id
    job_dir = get_job_dir(job_id)
    t = _JobTimer(120, job_id)  # SEO jobs are fast
    try:
        log.info("Starting SEO job %s — topic: %r", job_id, job.topic)
        t.step("processing_seo")
        result = generate_seo(topic=job.topic, job_dir=job_dir)
        seo_path = job_dir / "seo_output.json"
        t.check()
        mark_done(job_id, str(seo_path))
        log.info("SEO job %s — DONE (%d titles generated)", job_id, len(result.get("titles", [])))
        notify_job_done(job_id, job.topic, job.user_id, None)
    except _JobTimedOut:
        log.warning("Job %s — stopped after timeout", job_id)
    except Exception as exc:
        log.exception("SEO job %s — FAILED: %s", job_id, exc)
        _fail(job, exc)
    finally:
        t.cancel()


def _run_article(job) -> None:
    """
    Article → Video pipeline.
    Extracts the article, generates content via LLM, then runs the
    identical TTS → images → compose pipeline as _run_video().
    """
    job_id = job.id
    job_dir = get_job_dir(job_id)
    t = _JobTimer(settings.JOB_TIMEOUT, job_id)

    try:
        source_url = getattr(job, "source_url", None) or job.topic
        log.info("Starting article job %s — url: %r", job_id, source_url)

        # Step 1 — Fetch and extract article text
        t.step("processing_extract")
        article = extract_article(source_url)
        log.info("Job %s — extracted %d chars from %r", job_id, len(article["text"]), article["title"])

        # Step 2 — LLM: convert article to script + scene prompts
        t.step("processing_llm")
        _style_tones = {
            "cinematic":   "cinematic, dramatic, high-production, visually rich",
            "documentary": "documentary-style, informative, authoritative and factual",
            "minimal":     "minimal, calm, clean, conversational and approachable",
            "energetic":   "high-energy, fast-paced, exciting and bold",
        }
        tone = _style_tones.get(getattr(job, "video_style", "cinematic") or "cinematic", "engaging")
        content = article_to_content(
            article=article,
            job_dir=job_dir,
            language=job.language,
            tone=tone,
        )
        log.info("Job %s — LLM done, script: %d words", job_id, len(content["script"].split()))

        # Step 3 — TTS
        t.step("processing_tts")
        audio_path = generate_voice(
            script=content["script"],
            job_dir=job_dir,
            voice=job.voice,
        )
        log.info("Job %s — TTS done: %s", job_id, audio_path.name)

        # Step 4 — Images
        t.step("processing_images")
        image_paths = generate_images(
            scene_prompts=content["scene_prompts"],
            job_dir=job_dir,
        )
        log.info("Job %s — Images done: %d scenes", job_id, len(image_paths))

        # Step 5 — Compose
        t.step("processing_compose")
        video_path = compose_video(
            images=image_paths,
            voiceover=audio_path,
            content=content,
            job_dir=job_dir,
        )
        log.info("Job %s — Compose done: %s", job_id, video_path.name)

        cleanup_tmp(job_id)
        t.check()
        mark_done(job_id, str(video_path))
        log.info("Job %s — DONE", job_id)
        notify_job_done(job_id, job.topic, job.user_id, None)

    except _JobTimedOut:
        log.warning("Job %s — stopped after timeout", job_id)
    except Exception as exc:
        log.exception("Article job %s — FAILED: %s", job_id, exc)
        _fail(job, exc)
    finally:
        t.cancel()


def _run_shorts(job) -> None:
    """YouTube URL → multiple 9:16 viral clip shorts."""
    import json as _json
    job_id = job.id
    job_dir = get_job_dir(job_id)
    t = _JobTimer(settings.JOB_TIMEOUT, job_id)

    try:
        source_url = getattr(job, "source_url", None) or job.topic
        clip_count = int(getattr(job, "shorts_count", None) or 3)
        max_clip_dur = int(getattr(job, "shorts_max_dur", None) or 60)
        caption_style = getattr(job, "shorts_caption_style", None) or "bold"
        log.info("Starting shorts job %s — url: %r clips: %d", job_id, source_url, clip_count)

        # Step 1 — Fetch video metadata
        t.step("processing_metadata")
        info = get_video_info(source_url)
        log.info("Job %s — video: %r (%.0fs)", job_id, info["title"], info["duration"])

        # Step 2 — Fetch transcript
        t.step("processing_transcript")
        transcript = get_transcript(source_url)
        timed_text = transcript_to_timed_text(transcript)
        log.info("Job %s — transcript: %d segments", job_id, len(transcript))

        # Step 3 — LLM: select viral moments
        t.step("processing_llm")
        selections = select_viral_moments(
            title=info["title"],
            transcript_timed=timed_text,
            duration=info["duration"],
            count=clip_count,
            max_clip_dur=max_clip_dur,
            job_dir=job_dir,
        )
        if not selections:
            raise PermanentError(
                "No suitable viral moments found in this video. "
                "The video may be too short, have no clear highlights, or be mostly intro/outro."
            )
        if len(selections) < clip_count:
            log.warning("Job %s — only %d/%d moments found (video too short for more)", job_id, len(selections), clip_count)
        log.info("Job %s — %d moments selected", job_id, len(selections))

        # Step 4 — Download full video (once, cached)
        t.step("processing_download")
        source_video = download_video(source_url, job_dir)
        log.info("Job %s — video downloaded: %s", job_id, source_video.name)

        # Step 5 — Generate clips
        clips_dir = job_dir / "clips"
        clips_dir.mkdir(exist_ok=True)
        clip_results = []

        for i, sel in enumerate(selections):
            t.step(f"processing_clip_{i+1}")
            clip_path = clips_dir / f"clip_{i+1:02d}.mp4"
            log.info("Job %s — clip %d/%d: %.0fs–%.0fs %r",
                     job_id, i+1, len(selections), sel["start_sec"], sel["end_sec"], sel["hook_text"])
            generate_clip(
                source_video=source_video,
                start_sec=sel["start_sec"],
                end_sec=sel["end_sec"],
                hook_text=sel["hook_text"],
                transcript_segments=transcript,
                out_path=clip_path,
                caption_style=caption_style,
            )
            clip_results.append({
                "index": i + 1,
                "filename": clip_path.name,
                "title": sel["title"],
                "hook_text": sel["hook_text"],
                "hashtags": sel.get("hashtags", []),
                "start_sec": sel["start_sec"],
                "end_sec": sel["end_sec"],
                "reason": sel.get("reason", ""),
                "duration": sel["end_sec"] - sel["start_sec"],
            })
            log.info("Job %s — clip %d done: %s", job_id, i+1, clip_path.name)

        # Save output manifest
        output = {
            "video_title": info["title"],
            "video_url": source_url,
            "clips": clip_results,
        }
        manifest = job_dir / "shorts_output.json"
        manifest.write_text(_json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")

        t.check()

        mark_done(job_id, str(job_dir))
        log.info("Shorts job %s — DONE (%d clips)", job_id, len(clip_results))
        notify_job_done(job_id, info["title"], job.user_id, None)

    except _JobTimedOut:
        log.warning("Job %s — stopped after timeout", job_id)
    except Exception as exc:
        log.exception("Shorts job %s — FAILED: %s", job_id, exc)
        _fail(job, exc)
    finally:
        t.cancel()


def _run_video(job) -> None:
    """
    Execute all pipeline steps for a video job.
    Updates job status at each step.
    Marks done or failed in the DB when finished.
    """
    job_id = job.id
    job_dir = get_job_dir(job_id)

    # Timeout watchdog — see _JobTimer
    t = _JobTimer(settings.JOB_TIMEOUT, job_id)

    try:
        log.info("Starting video job %s — topic: %r", job_id, job.topic)

        # Step 1 — LLM: script + scene prompts + metadata
        t.step("processing_llm")
        _style_tones = {
            "cinematic":   "cinematic, dramatic, high-production, visually rich",
            "documentary": "documentary-style, informative, authoritative and factual",
            "minimal":     "minimal, calm, clean, conversational and approachable",
            "energetic":   "high-energy, fast-paced, exciting and bold",
        }
        tone = _style_tones.get(getattr(job, "video_style", "cinematic") or "cinematic", "engaging")
        content = generate_content(
            topic=job.topic,
            job_dir=job_dir,
            language=job.language,
            tone=tone,
        )
        log.info("Job %s — LLM done, script: %d words", job_id, len(content["script"].split()))

        # Step 2 — TTS: voiceover
        t.step("processing_tts")
        audio_path = generate_voice(
            script=content["script"],
            job_dir=job_dir,
            voice=job.voice,
        )
        log.info("Job %s — TTS done: %s", job_id, audio_path.name)

        # Step 3 — Image generation
        t.step("processing_images")
        image_paths = generate_images(
            scene_prompts=content["scene_prompts"],
            job_dir=job_dir,
        )
        log.info("Job %s — Images done: %d scenes", job_id, len(image_paths))

        # Step 4 — Compose video
        t.step("processing_compose")
        video_path = compose_video(
            images=image_paths,
            voiceover=audio_path,
            content=content,
            job_dir=job_dir,
        )
        log.info("Job %s — Compose done: %s", job_id, video_path.name)

        # Step 5 — YouTube upload (optional)
        youtube_url = None
        if job.youtube_upload:
            t.step("processing_upload")
            youtube_url = upload_to_youtube(video_path, content)
            log.info("Job %s — Uploaded: %s", job_id, youtube_url)

        # Clean temp files
        cleanup_tmp(job_id)

        t.check()

        mark_done(job_id, str(video_path), youtube_url)
        log.info("Job %s — DONE", job_id)
        notify_job_done(job_id, job.topic, job.user_id, youtube_url)

    except _JobTimedOut:
        log.warning("Job %s — stopped after timeout", job_id)
    except Exception as exc:
        log.exception("Job %s — FAILED: %s", job_id, exc)
        _fail(job, exc)
    finally:
        t.cancel()


def _fail(job, exc: Exception) -> None:
    """Record a failure. Permanent errors fail at once; others are re-queued."""
    retry = not _is_permanent(exc)
    mark_failed(job.id, str(exc), retry=retry)
    notify_job_failed(job.id, job.topic, job.user_id, str(exc))


_BAD_KEY_MARKERS = ("API_KEY_INVALID", "API key not valid", "Incorrect API key", "invalid_api_key")


def _is_permanent(exc: BaseException) -> bool:
    """True if this error (or one it wraps) can't be fixed by retrying —
    including a rejected API key, which providers report as a generic error."""
    seen = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        if isinstance(exc, PermanentError) or any(m in str(exc) for m in _BAD_KEY_MARKERS):
            return True
        exc = exc.__cause__ or exc.__context__
    return False


class _JobTimedOut(Exception):
    """Raised inside the worker thread when its job has exceeded its timeout."""


class _JobTimer:
    """
    Timeout watchdog. Python can't kill a thread, so on timeout the job is
    marked failed (no retry — avoids a second run billing the user's API key
    while the first is still going), and the worker thread stops at its next
    checkpoint: every step() and the check() before mark_done().
    """

    def __init__(self, timeout: int, job_id: str) -> None:
        self._job_id = job_id
        self._timeout = timeout
        self._expired = threading.Event()
        self._timer = threading.Timer(timeout, self._on_timeout)
        self._timer.daemon = True
        self._timer.start()

    def check(self) -> None:
        if self._expired.is_set():
            raise _JobTimedOut()

    def step(self, status: str) -> None:
        """Checkpoint, then record the job's new status."""
        self.check()
        update_status(self._job_id, status)

    def cancel(self) -> None:
        self._timer.cancel()

    def _on_timeout(self) -> None:
        self._expired.set()
        log.error("Job %s timed out after %ds", self._job_id, self._timeout)
        mark_failed(self._job_id, f"Timed out after {self._timeout}s", retry=False)
