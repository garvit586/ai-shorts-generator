"""
pipeline/composer.py

Assembles the final YouTube Short from images + voiceover:
  - Ken Burns zoom/pan on each scene image
  - Voiceover audio + optional background music
  - Hook text overlay + auto-generated subtitles
  - Loudnorm to -14 LUFS
  - Output: 1080x1920, H264, up to 59 seconds

Adapted from video_generator/pipeline/composer/ffmpeg.py — made topic-generic.
"""

from __future__ import annotations

import logging
import re
import subprocess
from pathlib import Path

from config import settings
from pipeline.tts import probe_duration

log = logging.getLogger(__name__)

_W = settings.VIDEO_WIDTH
_H = settings.VIDEO_HEIGHT
_FPS = settings.VIDEO_FPS
_CRF = settings.VIDEO_CRF
_PRESET = settings.VIDEO_PRESET
_MAX_DUR = settings.VIDEO_MAX_DURATION


# ── Path helpers ──────────────────────────────────────────────────────────────

def _p(path: Path) -> str:
    """Normalize path for FFmpeg on Windows."""
    return str(path).replace("\\", "/")


def _font() -> str:
    """Escape font path for FFmpeg drawtext (colons must be escaped)."""
    return settings.FONT_PATH.replace(":", "\\:")


# ── FFmpeg runners ────────────────────────────────────────────────────────────

def _run(cmd: list[str], label: str = "") -> bool:
    if label:
        log.info("FFmpeg: %s", label)
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        log.error("FFmpeg failed (rc=%d): %s", r.returncode, r.stderr[-800:])
        return False
    return True


# ── Ken Burns clip ────────────────────────────────────────────────────────────

_KB_MODES = ["zoom_in", "zoom_out", "zoom_in_left", "zoom_out_right"]


def _kb_filter(duration: float, mode: str) -> str:
    d = int(duration * _FPS)
    step = 0.0003
    z_end = 1.3

    if mode == "zoom_in":
        zf = f"zoompan=z='min(zoom+{step},{z_end})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
    elif mode == "zoom_out":
        zf = f"zoompan=z='if(lte(zoom,1.001),{z_end},max(1.001,zoom-{step}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
    elif mode == "zoom_in_left":
        zf = f"zoompan=z='min(zoom+{step},1.25)':x='if(lte(zoom,1),0,iw/2-(iw/zoom/2))':y='ih/2-(ih/zoom/2)'"
    else:
        zf = f"zoompan=z='if(lte(zoom,1.001),1.25,max(1.001,zoom-{step}))':x='if(gte(zoom,1.2),iw-(iw/zoom),iw/2-(iw/zoom/2))':y='ih/2-(ih/zoom/2)'"

    return (
        f"scale={_W*2}:{_H*2}:force_original_aspect_ratio=increase,"
        f"crop={_W*2}:{_H*2},"
        f"{zf}:d={d}:s={_W}x{_H}:fps={_FPS}"
    )


def _make_kb_clip(img: Path, out: Path, duration: float, mode: str) -> bool:
    if out.exists():
        return True
    return _run([
        settings.FFMPEG_PATH, "-y",
        "-loop", "1", "-i", _p(img),
        "-vf", _kb_filter(duration, mode),
        "-t", str(duration),
        "-c:v", "libx264", "-preset", _PRESET, "-crf", str(_CRF),
        "-pix_fmt", "yuv420p", "-an",
        _p(out),
    ], f"Ken Burns: {img.name}")


# ── Visual track ──────────────────────────────────────────────────────────────

def _build_visual(images: list[Path], tmp_dir: Path, clip_dur: float) -> Path | None:
    clips: list[Path] = []
    for i, img in enumerate(images):
        clip = tmp_dir / f"kb_{i+1}.mp4"
        mode = _KB_MODES[i % len(_KB_MODES)]
        if not _make_kb_clip(img, clip, clip_dur, mode):
            return None
        clips.append(clip)

    concat_list = tmp_dir / "concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{_p(c)}'" for c in clips), encoding="utf-8"
    )
    visual = tmp_dir / "visual.mp4"
    if visual.exists():
        visual.unlink()
    ok = _run([
        settings.FFMPEG_PATH, "-y",
        "-f", "concat", "-safe", "0",
        "-i", _p(concat_list),
        "-c", "copy",
        _p(visual),
    ], "Concat Ken Burns clips")
    return visual if ok else None


# ── Audio mix ─────────────────────────────────────────────────────────────────

def _build_audio(voiceover: Path, total_dur: float, tmp_dir: Path, bg_music: Path | None = None) -> Path | None:
    mixed = tmp_dir / "audio_mix.wav"
    if mixed.exists():
        mixed.unlink()

    if bg_music and bg_music.exists():
        filter_complex = (
            "[0:a]volume=1.0[voice];"
            "[1:a]volume=0.10,afade=in:d=1,afade=out:st={fade_st}:d=2[bg];"
            "[voice][bg]amix=inputs=2:duration=first:normalize=0[mix];"
            "[mix]loudnorm=I=-14:LRA=11:TP=-1.5[out]"
        ).format(fade_st=max(0, total_dur - 2))
        ok = _run([
            settings.FFMPEG_PATH, "-y",
            "-i", _p(voiceover),
            "-i", _p(bg_music),
            "-filter_complex", filter_complex,
            "-map", "[out]",
            "-t", str(total_dur),
            "-ar", "48000", "-ac", "2",
            _p(mixed),
        ], "Mix voiceover + background music")
    else:
        ok = _run([
            settings.FFMPEG_PATH, "-y",
            "-i", _p(voiceover),
            "-af", f"loudnorm=I=-14:LRA=11:TP=-1.5",
            "-t", str(total_dur),
            "-ar", "48000", "-ac", "2",
            _p(mixed),
        ], "Normalize voiceover audio")

    return mixed if ok else None


# ── Subtitles ─────────────────────────────────────────────────────────────────

def _make_srt(script: str, duration: float, tmp_dir: Path) -> Path:
    """Split script into ~4-word chunks, time them evenly over the audio duration."""
    words = script.split()
    chunk_size = 4
    chunks = [" ".join(words[i:i+chunk_size]) for i in range(0, len(words), chunk_size)]
    if not chunks:
        chunks = [script]
    chunk_dur = duration / len(chunks)

    srt_lines: list[str] = []
    for idx, chunk in enumerate(chunks):
        start = idx * chunk_dur
        end = (idx + 1) * chunk_dur
        srt_lines.append(f"{idx+1}")
        srt_lines.append(f"{_srt_ts(start)} --> {_srt_ts(end)}")
        srt_lines.append(chunk.upper())
        srt_lines.append("")

    srt_path = tmp_dir / "subtitles.srt"
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")
    return srt_path


def _srt_ts(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


# ── Text overlay filter ───────────────────────────────────────────────────────

def _esc(text: str) -> str:
    return (
        text
        .replace("\\", "\\\\")
        .replace("'", "’")
        .replace(":", "\\:")
        .replace("[", "\\[")
        .replace("]", "\\]")
        .replace(",", "\\,")
    )


def _text_overlay(hook_line: str, total_dur: float) -> str:
    font = _font()
    filters: list[str] = []

    # Hook: centered, large, shown for first 3 seconds
    if hook_line:
        words = hook_line.split()
        mid = len(words) // 2
        line1 = " ".join(words[:mid]) if mid else hook_line
        line2 = " ".join(words[mid:]) if mid else ""
        cy = _H // 2 - 40
        filters.append(
            f"drawtext=text='{_esc(line1)}':fontfile='{font}':fontsize=56"
            f":fontcolor=white:x=(w-text_w)/2:y={cy}"
            f":shadowcolor=black:shadowx=3:shadowy=3"
            f":enable='between(t,0,3)'"
        )
        if line2:
            filters.append(
                f"drawtext=text='{_esc(line2)}':fontfile='{font}':fontsize=56"
                f":fontcolor=white:x=(w-text_w)/2:y={cy+68}"
                f":shadowcolor=black:shadowx=3:shadowy=3"
                f":enable='between(t,0,3)'"
            )

    # Fade out at the end
    filters.append(f"fade=out:st={total_dur - 1.0:.2f}:d=1.0")

    return ",".join(filters)


# ── Final mux ─────────────────────────────────────────────────────────────────

def _final_mux(
    visual: Path,
    audio: Path,
    hook_line: str,
    total_dur: float,
    out: Path,
) -> bool:
    # Hook-text overlay skipped for now — same missing-glyph problem as captions for
    # non-Latin scripts (FONT_PATH has no Devanagari support). _text_overlay still
    # takes hook_line so this is a one-line change to re-enable once fonts are fixed.
    vf = _text_overlay("", total_dur)

    return _run([
        settings.FFMPEG_PATH, "-y",
        "-i", _p(visual),
        "-i", _p(audio),
        "-vf", vf,
        "-c:v", "libx264", "-preset", _PRESET, "-crf", str(_CRF),
        "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-t", str(total_dur),
        "-movflags", "+faststart",
        _p(out),
    ], f"Final mux → {out.name}")


# ── Main entry point ──────────────────────────────────────────────────────────

def compose_video(
    images: list[Path],
    voiceover: Path,
    content: dict,
    job_dir: Path,
    bg_music: Path | None = None,
) -> Path:
    """
    Compose final video from images + voiceover + content metadata.
    Returns path to final.mp4.
    """
    out = job_dir / "final.mp4"
    if out.exists():
        log.info("Cache hit — final.mp4 exists for job %s", job_dir.name)
        return out

    tmp_dir = job_dir / "tmp"
    tmp_dir.mkdir(exist_ok=True)

    if not images:
        raise FileNotFoundError(f"No scene images found in {job_dir}")

    audio_dur = probe_duration(voiceover)
    if audio_dur <= 0:
        raise RuntimeError(f"Could not probe voiceover duration: {voiceover}")

    total_dur = min(audio_dur + 1.0, float(_MAX_DUR))  # 1s buffer after narration ends
    clip_dur = total_dur / len(images)

    log.info("Job %s — audio: %.1fs, total: %.1fs, %d images (%.1fs each)",
             job_dir.name, audio_dur, total_dur, len(images), clip_dur)

    visual = _build_visual(images, tmp_dir, clip_dur)
    if visual is None:
        raise RuntimeError(f"Visual track failed for job {job_dir.name}")

    audio = _build_audio(voiceover, total_dur, tmp_dir, bg_music)
    if audio is None:
        raise RuntimeError(f"Audio mix failed for job {job_dir.name}")

    if not _final_mux(visual, audio, content.get("hook_line", ""), total_dur, out):
        raise RuntimeError(f"Final mux failed for job {job_dir.name}")

    log.info("Video ready: %s (%.1fs)", out.name, total_dur)
    return out
