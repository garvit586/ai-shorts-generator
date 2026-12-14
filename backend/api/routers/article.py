"""
api/routers/article.py

POST /article-video          — create a Blog→Video job
GET  /article-video          — list user's article jobs
GET  /article-video/{id}     — get job status (same shape as /jobs/{id})
"""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, HttpUrl
from sqlalchemy.orm import Session

from api.middleware.auth import get_current_user
from api.middleware.rate_limiter import limiter
from db.database import SessionLocal
from db.models import Job, User
from db.queue import enqueue, get_queue_depth, get_queue_position, get_today_usage
from config import settings

router = APIRouter(prefix="/article-video", tags=["article-video"])

_VOICES = [
    "en-IN-PrabhatNeural",
    "en-US-AndrewNeural",
    "en-US-AriaNeural",
    "en-GB-RyanNeural",
    "en-AU-WilliamNeural",
]


# ── Schemas ───────────────────────────────────────────────────────────────────

class CreateArticleRequest(BaseModel):
    url: str = Field(..., description="Blog or article URL to convert")
    language: str = Field("en", description="Narration language code")
    voice: str = Field("en-IN-PrabhatNeural")
    aspect_ratio: str = Field("9:16")
    video_style: str = Field("cinematic")


class ArticleJobResponse(BaseModel):
    id: str
    topic: str
    source_url: str | None
    status: str
    language: str
    voice: str
    aspect_ratio: str
    video_style: str
    queued_at: str
    started_at: str | None
    finished_at: str | None
    error_message: str | None
    queue_position: int | None = None
    youtube_url: str | None = None


def _to_response(job: Job) -> ArticleJobResponse:
    pos = get_queue_position(job.id) if job.status == "queued" else None
    return ArticleJobResponse(
        id=job.id,
        topic=job.topic,
        source_url=getattr(job, "source_url", None),
        status=job.status,
        language=job.language,
        voice=job.voice,
        aspect_ratio=job.aspect_ratio or "9:16",
        video_style=job.video_style or "cinematic",
        queued_at=job.queued_at.isoformat() if job.queued_at else "",
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
        error_message=job.error_message,
        queue_position=pos,
        youtube_url=job.youtube_url,
    )


# ── POST /article-video ───────────────────────────────────────────────────────

@router.post("", status_code=202)
@limiter.limit(settings.JOB_RATE_LIMIT)
def create_article_job(
    request: Request,
    req: CreateArticleRequest,
    current_user: User = Depends(get_current_user),
):
    # Basic URL validation
    url = req.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=422, detail="URL must start with http:// or https://")

    if get_queue_depth() >= settings.MAX_QUEUE_DEPTH:
        raise HTTPException(status_code=503, detail="Server busy. Try again in a moment.")

    used_today = get_today_usage(current_user.id)
    if used_today >= settings.MAX_JOBS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit reached ({settings.MAX_JOBS_PER_DAY} jobs/day).",
        )

    job = enqueue(
        topic=url,           # will be replaced with article title after extraction
        job_type="article",
        language=req.language,
        voice=req.voice,
        aspect_ratio=req.aspect_ratio,
        video_style=req.video_style,
        source_url=url,
        user_id=current_user.id,
    )
    pos = get_queue_position(job.id)
    return {"job_id": job.id, "status": job.status, "queue_position": pos}


# ── GET /article-video ────────────────────────────────────────────────────────

@router.get("", response_model=list[ArticleJobResponse])
def list_article_jobs(current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        jobs = (
            db.query(Job)
            .filter(Job.user_id == current_user.id, Job.job_type == "article")
            .order_by(Job.queued_at.desc())
            .limit(50)
            .all()
        )
        return [_to_response(j) for j in jobs]
    finally:
        db.close()


# ── GET /article-video/{id} ───────────────────────────────────────────────────

@router.get("/{job_id}", response_model=ArticleJobResponse)
def get_article_job(job_id: str, current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id, Job.job_type == "article").first()
        if not job:
            raise HTTPException(status_code=404, detail="Article job not found")
        if job.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied")
        return _to_response(job)
    finally:
        db.close()
