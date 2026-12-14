"""
pipeline/shorts/downloader.py

Fetches YouTube video metadata, transcript, and downloads the video using yt-dlp.
Downloads to a local file (not stream URL) because most YouTube videos use DASH
format (separate video+audio streams) which can't be addressed as a single URL.
"""

from __future__ import annotations

import json
import logging
import subprocess
from pathlib import Path

from pipeline.errors import PermanentError

log = logging.getLogger(__name__)

_YT_DLP = "yt-dlp"
_MAX_DURATION_SEC = 30 * 60  # 30 minutes


class YoutubeError(Exception):
    pass


class YoutubeInputError(YoutubeError, PermanentError):
    """The video itself can't be processed (too long, no transcript, bad URL)."""


def get_video_info(url: str) -> dict:
    """
    Fetch video metadata only (no format selection — avoids format-not-available errors).
    Returns: {video_id, title, duration, thumbnail_url}
    """
    log.info("Fetching video info for %s", url)
    try:
        result = subprocess.run(
            [
                _YT_DLP,
                "--dump-json",
                "--no-playlist",
                "--no-warnings",
                # No -f flag — just fetch metadata for any available format
                url,
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except FileNotFoundError:
        raise YoutubeError("yt-dlp is not installed.")
    except subprocess.TimeoutExpired:
        raise YoutubeError("Timed out fetching video info from YouTube.")

    if result.returncode != 0:
        err = result.stderr.strip()[:400]
        raise YoutubeError(f"yt-dlp failed: {err}")

    try:
        # yt-dlp may output multiple JSON lines for playlists — take the first
        first_line = result.stdout.strip().splitlines()[0]
        info = json.loads(first_line)
    except (json.JSONDecodeError, IndexError) as exc:
        raise YoutubeError(f"Failed to parse yt-dlp output: {exc}") from exc

    duration = info.get("duration", 0)
    if duration > _MAX_DURATION_SEC:
        raise YoutubeInputError(
            f"Video is {duration // 60} minutes long — maximum supported is 30 minutes."
        )

    return {
        "video_id": info.get("id", ""),
        "title": info.get("title", "YouTube Video"),
        "duration": duration,
        "thumbnail_url": info.get("thumbnail", ""),
    }


def download_video(url: str, job_dir: Path) -> Path:
    """
    Download the YouTube video to job_dir/source.mp4.
    Uses bestvideo+bestaudio merged to mp4 (handles DASH streams correctly).
    Returns the path to the downloaded file.
    Skips download if the file already exists (cache).
    """
    out_path = job_dir / "source.mp4"
    if out_path.exists() and out_path.stat().st_size > 1024:
        log.info("Cache hit — source.mp4 already downloaded for job %s", job_dir.name)
        return out_path

    log.info("Downloading video to %s", out_path)
    try:
        result = subprocess.run(
            [
                _YT_DLP,
                "--no-playlist",
                "--no-warnings",
                # Prefer 720p or lower; merge DASH streams into a single mp4
                "-f", "bestvideo[height<=720]+bestaudio/bestvideo+bestaudio/best",
                "--merge-output-format", "mp4",
                "-o", str(out_path),
                url,
            ],
            capture_output=True,
            text=True,
            timeout=600,  # 10 minutes max for download
        )
    except FileNotFoundError:
        raise YoutubeError("yt-dlp is not installed.")
    except subprocess.TimeoutExpired:
        raise YoutubeError("Video download timed out (10 min limit).")

    if result.returncode != 0:
        err = result.stderr.strip()[-400:]
        raise YoutubeError(f"Video download failed: {err}")

    if not out_path.exists() or out_path.stat().st_size < 1024:
        raise YoutubeError("Video download produced an empty file.")

    log.info("Download complete: %s (%.1f MB)", out_path.name, out_path.stat().st_size / 1e6)
    return out_path


def get_transcript(url: str) -> list[dict]:
    """
    Fetch YouTube transcript (captions).
    Returns: [{start: float, duration: float, text: str}, ...]

    Strategy (in order):
    1. youtube-transcript-api — manual + auto captions via YouTube API
    2. yt-dlp subtitle download — auto-generated captions via yt-dlp
    """
    log.info("Fetching transcript for %s", url)
    video_id = _extract_video_id(url)

    # ── Strategy 1: youtube-transcript-api ────────────────────────────────────
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        api = YouTubeTranscriptApi()
        try:
            result = api.fetch(video_id, languages=["en", "en-US", "en-GB"])
        except Exception:
            transcript_list = api.list(video_id)
            transcript_obj = next(iter(transcript_list), None)
            if transcript_obj is None:
                raise ValueError("empty list")
            result = transcript_obj.fetch()

        transcript = [
            {"text": seg.text, "start": seg.start, "duration": getattr(seg, "duration", 2.0)}
            for seg in result
        ]
        if transcript:
            log.info("Transcript fetched via youtube-transcript-api: %d segments", len(transcript))
            return transcript
    except ImportError:
        log.warning("youtube-transcript-api not installed — skipping")
    except Exception as exc:
        log.warning("youtube-transcript-api failed (%s) — trying yt-dlp fallback", exc)

    # ── Strategy 2: yt-dlp auto-generated subtitles ───────────────────────────
    log.info("Trying yt-dlp subtitle fallback for %s", url)
    transcript = _get_transcript_ytdlp(url, video_id)
    if transcript:
        log.info("Transcript fetched via yt-dlp: %d segments", len(transcript))
        return transcript
    log.warning("yt-dlp subtitle fallback found nothing — trying Gemini STT")

    # ── Strategy 3: Gemini audio transcription ────────────────────────────────
    transcript = _get_transcript_gemini(url, video_id)
    if transcript:
        log.info("Transcript fetched via Gemini STT: %d segments", len(transcript))
        return transcript

    raise YoutubeInputError(
        "Could not extract transcript for this video via any method (captions, auto-subs, or audio transcription)."
    )


def _get_transcript_ytdlp(url: str, video_id: str) -> list[dict]:
    """Download auto-generated subtitles via yt-dlp and parse to transcript format."""
    import tempfile, re

    with tempfile.TemporaryDirectory() as tmp:
        out_tmpl = str(Path(tmp) / "%(id)s")
        result = subprocess.run(
            [
                _YT_DLP,
                "--no-playlist", "--no-warnings",
                "--write-auto-subs", "--write-subs",
                "--sub-lang", "en.*",
                "--sub-format", "vtt",
                "--skip-download",
                "-o", out_tmpl,
                url,
            ],
            capture_output=True, text=True, timeout=60,
        )
        # Find any .vtt file written
        vtt_files = list(Path(tmp).glob(f"{video_id}*.vtt"))
        if not vtt_files:
            return []

        vtt_text = vtt_files[0].read_text(encoding="utf-8", errors="replace")
        return _parse_vtt(vtt_text)


def _parse_vtt(vtt: str) -> list[dict]:
    """Parse WebVTT subtitle text into [{text, start, duration}] segments."""
    import re

    segments = []
    # VTT cue pattern: timestamp --> timestamp\ntext
    cue_pattern = re.compile(
        r"(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s+-->\s+(\d{2}):(\d{2}):(\d{2})\.(\d{3})[^\n]*\n((?:.+\n?)+)",
        re.MULTILINE,
    )
    seen_texts: set[str] = set()

    for m in cue_pattern.finditer(vtt):
        start = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3)) + int(m.group(4)) / 1000
        end   = int(m.group(5)) * 3600 + int(m.group(6)) * 60 + int(m.group(7)) + int(m.group(8)) / 1000
        raw   = m.group(9).strip()
        # Strip VTT inline tags like <00:00:00.000><c>word</c>
        text  = re.sub(r"<[^>]+>", "", raw).strip()
        if not text or text in seen_texts:
            continue
        seen_texts.add(text)
        segments.append({"text": text, "start": start, "duration": max(end - start, 0.5)})

    return segments


def _get_transcript_gemini(url: str, video_id: str) -> list[dict]:
    """
    Download audio-only and transcribe via Gemini's multimodal audio API.
    Uses the Gemini File API to upload the audio, then asks for a
    timestamped JSON transcript.
    """
    import re
    import tempfile

    import google.generativeai as genai
    from config import settings

    genai.configure(api_key=settings.GEMINI_API_KEY)

    with tempfile.TemporaryDirectory() as tmp:
        audio_path = Path(tmp) / f"{video_id}.mp3"

        # Download audio only — much smaller than full video
        dl = subprocess.run(
            [
                _YT_DLP,
                "--no-playlist", "--no-warnings",
                "-f", "bestaudio",
                "--extract-audio", "--audio-format", "mp3",
                "--audio-quality", "5",  # medium quality is plenty for STT
                "-o", str(audio_path),
                url,
            ],
            capture_output=True, text=True, timeout=300,
        )
        if dl.returncode != 0 or not audio_path.exists():
            log.warning("Gemini STT: audio download failed — %s", dl.stderr[-200:])
            return []

        file_size_mb = audio_path.stat().st_size / 1e6
        log.info("Gemini STT: audio downloaded (%.1f MB), sending inline…", file_size_mb)

        # Pass audio as inline bytes — avoids File API entirely (works up to 20 MB)
        audio_bytes = audio_path.read_bytes()

        prompt = (
            "Transcribe every spoken word in this audio with precise timestamps.\n"
            "IMPORTANT: Always output the text in English regardless of the spoken language.\n"
            "- If the audio is in English → transcribe as-is\n"
            "- If the audio is in Hindi, Hinglish, or any other language → translate each segment to natural English\n"
            "Return ONLY a valid JSON array — no markdown, no explanation.\n"
            "Format: [{\"text\": \"spoken words in English\", \"start\": 0.0, \"duration\": 2.5}, ...]\n"
            "Rules:\n"
            "- 'start': start time in seconds (float, e.g. 12.3)\n"
            "- 'duration': how long the segment lasts in seconds (float)\n"
            "- 'text': 4-10 words in English per segment\n"
            "- Cover the full audio from start to finish\n"
            "- Do NOT include music, sound effects, or non-speech"
        )

        try:
            model = genai.GenerativeModel(settings.GEMINI_STT_MODEL)
            response = model.generate_content([
                {"mime_type": "audio/mpeg", "data": audio_bytes},
                prompt,
            ])
            raw = response.text.strip()
        except Exception as exc:
            log.warning("Gemini STT: generation failed — %s", exc)
            return []

        # Strip markdown code fences if present
        raw = re.sub(r"```(?:json)?\s*", "", raw).strip().strip("`").strip()

        try:
            data = json.loads(raw)
            if not isinstance(data, list):
                raise ValueError("expected a JSON array")
            segments = [
                {
                    "text": str(item.get("text", "")).strip(),
                    "start": float(item.get("start", 0)),
                    "duration": float(item.get("duration", 2.0)),
                }
                for item in data
                if item.get("text")
            ]
            return segments
        except Exception as exc:
            log.warning("Gemini STT: failed to parse response — %s\nRaw: %s", exc, raw[:300])
            return []


def transcript_to_timed_text(transcript: list[dict]) -> str:
    """Format transcript with [MM:SS] timestamps for LLM."""
    lines = []
    for seg in transcript:
        t = seg["start"]
        m, s = divmod(int(t), 60)
        lines.append(f"[{m:02d}:{s:02d}] {seg['text'].replace(chr(10), ' ')}")
    return "\n".join(lines)


def transcript_to_text(transcript: list[dict]) -> str:
    return " ".join(seg["text"].replace("\n", " ") for seg in transcript)


def _extract_video_id(url: str) -> str:
    import re
    m = re.search(r"(?:v=|youtu\.be/|/v/|/embed/|shorts/)([A-Za-z0-9_-]{11})", url)
    if m:
        return m.group(1)
    raise YoutubeInputError(f"Could not extract video ID from URL: {url}")
