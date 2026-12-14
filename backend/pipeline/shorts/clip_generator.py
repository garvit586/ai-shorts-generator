"""
pipeline/shorts/clip_generator.py

Extracts a single clip from a YouTube stream URL using FFmpeg:
  - Downloads only the needed segment (no full video download)
  - Crops 16:9 → 9:16 with blurred background
  - Burns in captions from transcript segment
  - Overlays hook text for first 2 seconds
"""

from __future__ import annotations

import logging
import subprocess
from pathlib import Path

from config import settings

log = logging.getLogger(__name__)

_W = settings.VIDEO_WIDTH    # 1080
_H = settings.VIDEO_HEIGHT   # 1920
_FPS = settings.VIDEO_FPS
_CRF = settings.VIDEO_CRF
_PRESET = settings.VIDEO_PRESET


def _p(path: Path) -> str:
    return str(path).replace("\\", "/")


def _font() -> str:
    return settings.FONT_PATH.replace(":", "\\:")


def _run(cmd: list[str], label: str = "") -> None:
    if label:
        log.info("FFmpeg: %s", label)
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        log.error("FFmpeg failed (rc=%d): %s", r.returncode, r.stderr[-800:])
        raise RuntimeError(f"FFmpeg failed for {label}: {r.stderr[-300:]}")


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


def _build_srt(transcript_segments: list[dict], start_sec: float, end_sec: float, out: Path) -> None:
    """Build an SRT file from transcript segments within [start_sec, end_sec], offset to 0."""
    # Find segments that overlap with the clip window
    clip_segs = []
    for seg in transcript_segments:
        seg_start = seg["start"]
        seg_end = seg_start + seg.get("duration", 2.0)
        if seg_end < start_sec or seg_start > end_sec:
            continue
        clip_segs.append({
            "start": max(seg_start - start_sec, 0),
            "end": min(seg_end - start_sec, end_sec - start_sec),
            "text": seg["text"].replace("\n", " ").strip(),
        })

    if not clip_segs:
        # No real transcript for this segment — generate placeholder
        out.write_text("", encoding="utf-8")
        return

    lines: list[str] = []
    for i, seg in enumerate(clip_segs):
        lines.append(str(i + 1))
        lines.append(f"{_ts(seg['start'])} --> {_ts(seg['end'])}")
        lines.append(seg["text"].upper())
        lines.append("")

    out.write_text("\n".join(lines), encoding="utf-8")


def _ts(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def generate_clip(
    source_video: Path,
    start_sec: float,
    end_sec: float,
    hook_text: str,
    transcript_segments: list[dict],
    out_path: Path,
    caption_style: str = "bold",
) -> Path:
    """
    Extract + process a single clip from a local video file.
    - Crops landscape → portrait (blur background + centered original)
    - Burns captions from transcript
    - Overlays hook text for first 2s
    Returns out_path.
    """
    if out_path.exists():
        log.info("Cache hit — clip exists: %s", out_path.name)
        return out_path

    duration = end_sec - start_sec
    tmp_dir = out_path.parent / "tmp"
    tmp_dir.mkdir(exist_ok=True)

    # Step 1: Extract raw clip from local video file
    raw_clip = tmp_dir / f"{out_path.stem}_raw.mp4"
    _download_clip(str(source_video), start_sec, duration, raw_clip)

    # Step 2: Build SRT for this clip
    srt_path = tmp_dir / f"{out_path.stem}.srt"
    _build_srt(transcript_segments, start_sec, end_sec, srt_path)

    # Step 3: Compose portrait clip with blur bg + captions + hook
    _compose_portrait(raw_clip, srt_path, hook_text, duration, out_path, caption_style)

    return out_path


def _download_clip(stream_url: str, start_sec: float, duration: float, out: Path) -> None:
    """Download a specific segment from the stream URL without downloading the full video."""
    if out.exists():
        return
    _run([
        settings.FFMPEG_PATH, "-y",
        "-ss", str(start_sec),
        "-i", stream_url,
        "-t", str(duration),
        "-c", "copy",
        "-avoid_negative_ts", "make_zero",
        _p(out),
    ], f"Download clip {out.stem} ({start_sec:.0f}s-{start_sec+duration:.0f}s)")


def _compose_portrait(
    raw_clip: Path,
    srt_path: Path,
    hook_text: str,
    duration: float,
    out: Path,
    caption_style: str,
) -> None:
    """
    Convert landscape clip to 9:16 portrait:
    - Background: full-width blurred version scaled to fill 1080x1920
    - Foreground: original centered, scaled to fit width (1080px wide)
    """
    font = _font()

    # Background: scale to fill height, gaussian blur
    bg = (
        f"scale={_W}:{_H}:force_original_aspect_ratio=increase,"
        f"crop={_W}:{_H},"
        f"gblur=sigma=20"
    )

    # Foreground: scale to 1080 wide, keep aspect ratio
    fg = f"scale={_W}:-2"

    # Overlay: center fg on bg
    overlay = f"overlay=(W-w)/2:(H-h)/2"

    filter_parts = [
        f"[0:v]split=2[bg_in][fg_in]",
        f"[bg_in]{bg}[bg]",
        f"[fg_in]{fg}[fg]",
        f"[bg][fg]{overlay}[composed]",
    ]

    # Caption style
    if caption_style != "none" and srt_path.exists() and srt_path.stat().st_size > 0:
        sub_style = (
            "FontName=Arial,FontSize=13,PrimaryColour=&HFFFFFF,"
            "OutlineColour=&H80000000,BorderStyle=3,Outline=1,"
            "Shadow=1,Alignment=2,MarginV=60"
        )
        filter_parts.append(
            f"[composed]subtitles='{_p(srt_path)}':force_style='{sub_style}'[with_subs]"
        )
        last_out = "with_subs"
    else:
        last_out = "composed"

    # Hook text overlay (first 2 seconds)
    if hook_text:
        hook_escaped = _esc(hook_text)
        words = hook_text.split()
        mid = len(words) // 2 or len(words)
        line1 = _esc(" ".join(words[:mid]))
        line2 = _esc(" ".join(words[mid:])) if mid < len(words) else ""
        cy = _H // 2 - 60
        hook_filter = (
            f"[{last_out}]"
            f"drawtext=text='{line1}':fontfile='{font}':fontsize=52"
            f":fontcolor=white:x=(w-text_w)/2:y={cy}"
            f":shadowcolor=black:shadowx=3:shadowy=3:enable='between(t,0,2.5)'"
        )
        if line2:
            hook_filter += (
                f",drawtext=text='{line2}':fontfile='{font}':fontsize=52"
                f":fontcolor=white:x=(w-text_w)/2:y={cy+64}"
                f":shadowcolor=black:shadowx=3:shadowy=3:enable='between(t,0,2.5)'"
            )
        hook_filter += f",fade=out:st={max(0, duration-1.0):.2f}:d=1.0[out]"
        filter_parts.append(hook_filter)
        map_out = "[out]"
    else:
        filter_parts.append(
            f"[{last_out}]fade=out:st={max(0, duration-1.0):.2f}:d=1.0[out]"
        )
        map_out = "[out]"

    filter_complex = ";".join(filter_parts)

    _run([
        settings.FFMPEG_PATH, "-y",
        "-i", _p(raw_clip),
        "-filter_complex", filter_complex,
        "-map", map_out,
        "-map", "0:a?",
        "-c:v", "libx264", "-preset", _PRESET, "-crf", str(_CRF),
        "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        "-t", str(duration),
        "-movflags", "+faststart",
        _p(out),
    ], f"Compose portrait clip → {out.name}")
