"""
api/routers/jobs.py

POST /jobs                    — enqueue a new video job
GET  /jobs                    — list jobs (user-scoped)
GET  /jobs/usage/today        — today's usage count
GET  /jobs/{id}               — get job status + result
GET  /jobs/{id}/thumbnail     — first scene image (PNG)
GET  /jobs/{id}/download      — download the final video
GET  /jobs/{id}/assets/{type} — download script | audio | images (zip)
POST /jobs/{id}/retry         — re-enqueue a failed job
"""

import io
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from jose import JWTError, jwt
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from api.middleware.auth import get_current_user, get_optional_user
from api.middleware.rate_limiter import limiter
from config import settings
from db.database import SessionLocal
from db.models import Job, User
from db.queue import (
    enqueue,
    get_queue_depth,
    get_queue_position,
    get_today_usage,
    get_user_active_count,
)
from storage import get_job_dir


def _user_from_token(token: str) -> User | None:
    """Resolve a JWT token string to a User — used for query-param auth on direct downloads."""
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            return None
        db = SessionLocal()
        try:
            return db.query(User).filter(User.id == user_id).first()
        finally:
            db.close()
    except JWTError:
        return None

router = APIRouter(prefix="/jobs", tags=["jobs"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class CreateJobRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500)
    content_mode: str = Field("custom", description="custom | trending | structured")
    language: str = Field("en", description="Language code, e.g. en, hi, es")
    voice: str | None = Field(None, description="edge-tts voice; uses default if not set")
    youtube_upload: bool = Field(False)
    aspect_ratio: str = Field("9:16", description="9:16 | 16:9 | 1:1")
    video_style: str = Field("cinematic", description="cinematic | documentary | minimal | energetic")


class JobResponse(BaseModel):
    id: str
    topic: str
    status: str
    content_mode: str
    language: str
    voice: str
    youtube_upload: bool
    aspect_ratio: str
    video_style: str
    queued_at: str
    started_at: str | None
    finished_at: str | None
    youtube_url: str | None
    retry_count: int
    error_message: str | None
    queue_position: int | None = None
    estimated_wait_seconds: int | None = None


def _to_response(job: Job, include_pos: bool = False) -> JobResponse:
    pos = get_queue_position(job.id) if include_pos and job.status == "queued" else None
    return JobResponse(
        id=job.id,
        topic=job.topic,
        status=job.status,
        content_mode=job.content_mode,
        language=job.language,
        voice=job.voice or settings.DEFAULT_VOICE,
        youtube_upload=job.youtube_upload,
        aspect_ratio=getattr(job, "aspect_ratio", "9:16") or "9:16",
        video_style=getattr(job, "video_style", "cinematic") or "cinematic",
        queued_at=job.queued_at.isoformat() if job.queued_at else "",
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
        youtube_url=job.youtube_url,
        retry_count=job.retry_count,
        error_message=job.error_message,
        queue_position=pos,
        estimated_wait_seconds=pos * 180 if pos is not None else None,
    )


def _allow_youtube_upload(user: User) -> bool:
    """client_secrets.json / youtube_token.json is one shared OAuth account for the
    whole deployment — only YOUTUBE_UPLOAD_EMAIL may use it until per-user OAuth ships."""
    return bool(settings.YOUTUBE_UPLOAD_EMAIL) and user.email == settings.YOUTUBE_UPLOAD_EMAIL


def _check_access(job_id: str, current_user: User | None, db: Session) -> Job:
    """Fetch a job and verify the current user can access it."""
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    if job.user_id and (not current_user or current_user.id != job.user_id):
        raise HTTPException(status_code=403, detail="Access denied")
    return job


# ── POST /jobs ────────────────────────────────────────────────────────────────

@router.post("", status_code=202)
@limiter.limit(settings.JOB_RATE_LIMIT)
def create_job(
    request: Request,
    req: CreateJobRequest,
    current_user: User = Depends(get_current_user),
):
    depth = get_queue_depth()
    if depth >= settings.MAX_QUEUE_DEPTH:
        raise HTTPException(
            status_code=503,
            detail=f"Server busy ({depth} jobs queued). Try again in a few minutes.",
        )

    used_today = get_today_usage(current_user.id)
    daily_limit = settings.MAX_JOBS_PER_DAY
    if used_today >= daily_limit:
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit reached ({daily_limit} jobs jobs/day). Try again tomorrow.",
        )
    active = get_user_active_count(current_user.id)
    if active >= settings.MAX_CONCURRENT_JOBS:
        raise HTTPException(
            status_code=429,
            detail="You already have a job processing. Wait for it to finish before submitting another.",
        )

    job = enqueue(
        topic=req.topic,
        content_mode=req.content_mode,
        language=req.language,
        voice=req.voice,
        youtube_upload=req.youtube_upload and _allow_youtube_upload(current_user),
        aspect_ratio=req.aspect_ratio,
        video_style=req.video_style,
        user_id=current_user.id,
    )

    pos = get_queue_position(job.id)
    return {
        "job_id": job.id,
        "status": job.status,
        "queue_position": pos,
        "estimated_wait_seconds": pos * 180,
        "message": f"Job queued at position {pos}.",
    }


# ── GET /jobs/usage/today ─────────────────────────────────────────────────────

@router.get("/usage/today")
def usage_today(
    request: Request,
    current_user: User | None = Depends(get_optional_user),
):
    if not current_user:
        raise HTTPException(status_code=401, detail="Login required")
    used = get_today_usage(current_user.id)
    limit = settings.MAX_JOBS_PER_DAY
    return {"used": used, "limit": limit, "tier": current_user.tier}


# ── GET /jobs ─────────────────────────────────────────────────────────────────

@router.get("", response_model=list[JobResponse])
def list_jobs(
    request: Request,
    limit: int = 20,
    offset: int = 0,
    current_user: User | None = Depends(get_optional_user),
):
    if not current_user:
        raise HTTPException(status_code=401, detail="Login to view your jobs.")

    db: Session = SessionLocal()
    try:
        jobs = (
            db.query(Job)
            .filter(Job.user_id == current_user.id)
            .order_by(Job.queued_at.desc())
            .offset(offset)
            .limit(min(limit, 100))
            .all()
        )
        return [_to_response(j) for j in jobs]
    finally:
        db.close()


# ── GET /jobs/{id} ────────────────────────────────────────────────────────────

@router.get("/{job_id}", response_model=JobResponse)
def get_job(
    job_id: str,
    request: Request,
    current_user: User | None = Depends(get_optional_user),
):
    db: Session = SessionLocal()
    try:
        job = _check_access(job_id, current_user, db)
        return _to_response(job, include_pos=True)
    finally:
        db.close()


# ── GET /jobs/{id}/thumbnail ──────────────────────────────────────────────────

@router.get("/{job_id}/thumbnail")
def get_thumbnail(
    job_id: str,
    request: Request,
    token: str | None = Query(None),
    current_user: User | None = Depends(get_optional_user),
):
    if not current_user and token:
        current_user = _user_from_token(token)
    db: Session = SessionLocal()
    try:
        _check_access(job_id, current_user, db)
    finally:
        db.close()

    thumb = get_job_dir(job_id) / "images" / "scene_01.png"
    if not thumb.exists():
        raise HTTPException(status_code=404, detail="Thumbnail not ready yet")
    return FileResponse(path=str(thumb), media_type="image/png")


# ── GET /jobs/{id}/assets/{type} ──────────────────────────────────────────────

@router.get("/{job_id}/assets/{asset_type}")
def download_asset(
    job_id: str,
    asset_type: str,
    request: Request,
    token: str | None = Query(None),
    current_user: User | None = Depends(get_optional_user),
):
    if not current_user and token:
        current_user = _user_from_token(token)
    db: Session = SessionLocal()
    try:
        job = _check_access(job_id, current_user, db)
        if job.status != "done":
            raise HTTPException(status_code=400, detail="Job not done yet")
    finally:
        db.close()

    job_dir = get_job_dir(job_id)

    if asset_type == "script":
        path = job_dir / "content.json"
        if not path.exists():
            raise HTTPException(status_code=404, detail="Script not found")
        return FileResponse(
            path=str(path),
            media_type="application/json",
            filename=f"script_{job_id[:8]}.json",
        )

    if asset_type == "audio":
        path = job_dir / "voiceover.mp3"
        if not path.exists():
            raise HTTPException(status_code=404, detail="Audio not found")
        return FileResponse(
            path=str(path),
            media_type="audio/mpeg",
            filename=f"voiceover_{job_id[:8]}.mp3",
        )

    if asset_type == "images":
        images_dir = job_dir / "images"
        images = sorted(images_dir.glob("scene_*.png")) if images_dir.exists() else []
        if not images:
            raise HTTPException(status_code=404, detail="Images not found")

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for img in images:
                zf.write(img, img.name)
        buf.seek(0)

        return StreamingResponse(
            buf,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="images_{job_id[:8]}.zip"'},
        )

    raise HTTPException(status_code=400, detail="asset_type must be: script | audio | images")


# ── POST /jobs/{id}/retry ─────────────────────────────────────────────────────

@router.post("/{job_id}/retry", status_code=202)
@limiter.limit(settings.JOB_RATE_LIMIT)
def retry_job(
    job_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    db: Session = SessionLocal()
    try:
        job = _check_access(job_id, current_user, db)
        if job.status != "failed":
            raise HTTPException(status_code=400, detail="Only failed jobs can be retried")
        topic = job.topic
        content_mode = job.content_mode
        language = job.language
        voice = job.voice
        youtube_upload = job.youtube_upload
        aspect_ratio = getattr(job, "aspect_ratio", "9:16") or "9:16"
        video_style = getattr(job, "video_style", "cinematic") or "cinematic"
        owner_id = job.user_id
    finally:
        db.close()

    depth = get_queue_depth()
    if depth >= settings.MAX_QUEUE_DEPTH:
        raise HTTPException(status_code=503, detail="Server busy. Try again later.")

    used_today = get_today_usage(current_user.id)
    if used_today >= settings.MAX_JOBS_PER_DAY:
        raise HTTPException(status_code=429, detail="Daily limit reached.")
    active = get_user_active_count(current_user.id)
    if active >= settings.MAX_CONCURRENT_JOBS:
        raise HTTPException(status_code=429, detail="You already have a job processing.")

    new_job = enqueue(
        topic=topic,
        content_mode=content_mode,
        language=language,
        voice=voice,
        youtube_upload=youtube_upload and _allow_youtube_upload(current_user),
        aspect_ratio=aspect_ratio,
        video_style=video_style,
        user_id=owner_id,
    )
    pos = get_queue_position(new_job.id)
    return {
        "job_id": new_job.id,
        "status": new_job.status,
        "queue_position": pos,
        "estimated_wait_seconds": pos * 180,
        "message": f"Retry queued at position {pos}.",
    }


# ── GET /jobs/{id}/download ───────────────────────────────────────────────────

@router.get("/{job_id}/download")
def download_video(
    job_id: str,
    request: Request,
    token: str | None = Query(None),
    current_user: User | None = Depends(get_optional_user),
):
    if not current_user and token:
        current_user = _user_from_token(token)
    db: Session = SessionLocal()
    try:
        job = _check_access(job_id, current_user, db)
        if job.status != "done":
            raise HTTPException(status_code=400, detail=f"Job not done yet (status: {job.status})")
        if not job.video_path or not Path(job.video_path).exists():
            raise HTTPException(status_code=404, detail="Video file not found on disk")
        return FileResponse(
            path=job.video_path,
            media_type="video/mp4",
            filename=f"video_{job_id[:8]}.mp4",
        )
    finally:
        db.close()
