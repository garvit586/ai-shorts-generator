"""
storage.py

All file I/O goes through here.
Swap point: replace internals with S3/R2 later without touching any other module.
"""

from pathlib import Path
from config import settings


def get_job_dir(job_id: str) -> Path:
    """Return the output directory for a job. Creates it if needed."""
    path = settings.OUTPUTS_DIR / job_id
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_images_dir(job_id: str) -> Path:
    path = get_job_dir(job_id) / "images"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_tmp_dir(job_id: str) -> Path:
    path = get_job_dir(job_id) / "tmp"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_audio_path(job_id: str) -> Path:
    return get_job_dir(job_id) / "voiceover.mp3"


def get_content_path(job_id: str) -> Path:
    return get_job_dir(job_id) / "content.json"


def get_video_path(job_id: str) -> Path:
    return get_job_dir(job_id) / "final.mp4"


def video_exists(job_id: str) -> bool:
    return get_video_path(job_id).exists()


def cleanup_tmp(job_id: str) -> None:
    """Remove temp files after composition."""
    tmp = get_job_dir(job_id) / "tmp"
    if tmp.exists():
        for f in tmp.iterdir():
            f.unlink(missing_ok=True)
        tmp.rmdir()
