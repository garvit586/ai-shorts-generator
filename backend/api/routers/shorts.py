"""
api/routers/shorts.py

POST /shorts                  — create a YouTube → Viral Shorts job
GET  /shorts                  — list user's shorts jobs
GET  /shorts/{id}             — job status + clip manifest
GET  /shorts/{id}/clip/{n}    — download clip n (token auth)
"""

import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse
from jose import JWTError, jwt
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from api.middleware.auth import get_current_user
from api.middleware.rate_limiter import limiter
from config import settings
from db.database import SessionLocal
from db.models import Job, User
from db.queue import enqueue, get_queue_depth, get_queue_position, get_today_usage
from storage import get_job_dir

router = APIRouter(prefix="/shorts", tags=["shorts"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class CreateShortsRequest(BaseModel):
    url: str = Field(..., description="YouTube video URL")
    clip_count: int = Field(3, ge=1, le=10, description="Number of clips to generate")
    max_clip_dur: int = Field(60, description="Max clip duration in seconds (15/30/60)")
    caption_style: str = Field("bold", description="bold | minimal | none")


class ClipInfo(BaseModel):
    index: int
    filename: str
    title: str
    hook_text: str
    hashtags: list[str]
    start_sec: float
    end_sec: float
    duration: float
    reason: str


class ShortsJobResponse(BaseModel):
    id: str
    topic: str
    source_url: str | None
    status: str
    clip_count: int
    queued_at: str
    started_at: str | None
    finished_at: str | None
    error_message: str | None
    queue_position: int | None = None
    video_title: str | None = None
    clips: list[ClipInfo] = []


def _load_manifest(job_dir: Path) -> dict | None:
    manifest = job_dir / "shorts_output.json"
    if manifest.exists():
        try:
            return json.loads(manifest.read_text(encoding="utf-8"))
        except Exception:
            pass
    return None


def _to_response(job: Job, include_clips: bool = False) -> ShortsJobResponse:
    pos = get_queue_position(job.id) if job.status == "queued" else None
    clips: list[ClipInfo] = []
    video_title = None

    if include_clips and job.status == "done" and job.video_path:
        manifest = _load_manifest(Path(job.video_path))
        if manifest:
            video_title = manifest.get("video_title")
            clips = [ClipInfo(**c) for c in manifest.get("clips", [])]

    return ShortsJobResponse(
        id=job.id,
        topic=job.topic,
        source_url=getattr(job, "source_url", None),
        status=job.status,
        clip_count=int(getattr(job, "shorts_count", None) or 3),
        queued_at=job.queued_at.isoformat() if job.queued_at else "",
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
        error_message=job.error_message,
        queue_position=pos,
        video_title=video_title,
        clips=clips,
    )


# ── Token helper (same pattern as jobs.py) ────────────────────────────────────

def _user_from_token(token: str) -> User | None:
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


# ── POST /shorts ──────────────────────────────────────────────────────────────

@router.post("", status_code=202)
@limiter.limit(settings.JOB_RATE_LIMIT)
def create_shorts_job(
    request: Request,
    req: CreateShortsRequest,
    current_user: User = Depends(get_current_user),
):
    url = req.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=422, detail="URL must start with http:// or https://")
    if "youtube.com" not in url and "youtu.be" not in url:
        raise HTTPException(status_code=422, detail="Only YouTube URLs are supported.")

    if get_queue_depth() >= settings.MAX_QUEUE_DEPTH:
        raise HTTPException(status_code=503, detail="Server busy. Try again in a moment.")

    used_today = get_today_usage(current_user.id)
    if used_today >= settings.MAX_JOBS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit reached ({settings.MAX_JOBS_PER_DAY} jobs/day).",
        )

    job = enqueue(
        topic=url,
        job_type="shorts",
        source_url=url,
        user_id=current_user.id,
    )

    # Store shorts-specific options in error_message temporarily — they'll be
    # read by the worker via job attributes. We store them as a JSON prefix
    # so the runner can parse them without new DB columns.
    # Actually, we use the DB columns added below.
    pos = get_queue_position(job.id)

    # Patch the extra fields directly in DB
    db = SessionLocal()
    try:
        j = db.query(Job).filter(Job.id == job.id).first()
        if j:
            j.shorts_count = req.clip_count
            j.shorts_max_dur = req.max_clip_dur
            j.shorts_caption_style = req.caption_style
            db.commit()
    finally:
        db.close()

    return {"job_id": job.id, "status": job.status, "queue_position": pos}


# ── GET /shorts ───────────────────────────────────────────────────────────────

@router.get("", response_model=list[ShortsJobResponse])
def list_shorts_jobs(current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        jobs = (
            db.query(Job)
            .filter(Job.user_id == current_user.id, Job.job_type == "shorts")
            .order_by(Job.queued_at.desc())
            .limit(50)
            .all()
        )
        return [_to_response(j) for j in jobs]
    finally:
        db.close()


# ── GET /shorts/{id} ──────────────────────────────────────────────────────────

@router.get("/{job_id}", response_model=ShortsJobResponse)
def get_shorts_job(job_id: str, current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id, Job.job_type == "shorts").first()
        if not job:
            raise HTTPException(status_code=404, detail="Shorts job not found")
        if job.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied")
        return _to_response(job, include_clips=True)
    finally:
        db.close()


# ── GET /shorts/{id}/clip/{n} ─────────────────────────────────────────────────

@router.get("/{job_id}/clip/{clip_index}")
def download_clip(
    job_id: str,
    clip_index: int,
    token: str | None = Query(None),
):
    user = _user_from_token(token) if token else None
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")

    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id, Job.job_type == "shorts").first()
        if not job:
            raise HTTPException(status_code=404, detail="Not found")
        if job.user_id != user.id:
            raise HTTPException(status_code=403, detail="Access denied")
        if job.status != "done":
            raise HTTPException(status_code=409, detail="Clips not ready yet")

        clip_path = get_job_dir(job_id) / "clips" / f"clip_{clip_index:02d}.mp4"
        if not clip_path.exists():
            raise HTTPException(status_code=404, detail=f"Clip {clip_index} not found")

        return FileResponse(
            clip_path,
            media_type="video/mp4",
            filename=f"short_{clip_index:02d}.mp4",
        )
    finally:
        db.close()
