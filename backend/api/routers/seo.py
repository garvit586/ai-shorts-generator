"""
api/routers/seo.py

POST /seo          — create SEO generation job
GET  /seo          — list user's SEO jobs
GET  /seo/{id}     — get job status + result (when done)
"""

from __future__ import annotations

import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from api.middleware.auth import get_current_user
from db.database import SessionLocal
from db.models import Job, User
from db.queue import enqueue, get_queue_depth, get_queue_position, get_today_usage
from config import settings

router = APIRouter(prefix="/seo", tags=["seo"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class CreateSeoRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=1000,
                       description="Topic, keyword, or paste an existing script")


class SeoJobResponse(BaseModel):
    id: str
    topic: str
    status: str
    queued_at: str
    started_at: str | None
    finished_at: str | None
    error_message: str | None
    queue_position: int | None = None
    result: dict | None = None


def _to_response(job: Job, include_result: bool = False) -> SeoJobResponse:
    result = None
    if include_result and job.status == "done" and job.video_path:
        seo_path = Path(job.video_path)
        if seo_path.exists():
            try:
                result = json.loads(seo_path.read_text(encoding="utf-8"))
            except Exception:
                pass

    pos = None
    if job.status == "queued":
        pos = get_queue_position(job.id)

    return SeoJobResponse(
        id=job.id,
        topic=job.topic,
        status=job.status,
        queued_at=job.queued_at.isoformat() if job.queued_at else "",
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
        error_message=job.error_message,
        queue_position=pos,
        result=result,
    )


# ── POST /seo ─────────────────────────────────────────────────────────────────

@router.post("", status_code=202)
def create_seo_job(
    req: CreateSeoRequest,
    current_user: User = Depends(get_current_user),
):
    if get_queue_depth() >= settings.MAX_QUEUE_DEPTH:
        raise HTTPException(status_code=503, detail="Server busy. Try again in a moment.")

    used_today = get_today_usage(current_user.id)
    if used_today >= settings.MAX_JOBS_PER_DAY:
        raise HTTPException(status_code=429, detail=f"Daily limit reached ({settings.MAX_JOBS_PER_DAY} jobs/day).")

    job = enqueue(
        topic=req.topic,
        job_type="seo",
        user_id=current_user.id,
    )
    pos = get_queue_position(job.id)
    return {"job_id": job.id, "status": job.status, "queue_position": pos}


# ── GET /seo ──────────────────────────────────────────────────────────────────

@router.get("", response_model=list[SeoJobResponse])
def list_seo_jobs(current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        jobs = (
            db.query(Job)
            .filter(Job.user_id == current_user.id, Job.job_type == "seo")
            .order_by(Job.queued_at.desc())
            .limit(50)
            .all()
        )
        return [_to_response(j) for j in jobs]
    finally:
        db.close()


# ── GET /seo/{id} ─────────────────────────────────────────────────────────────

@router.get("/{job_id}", response_model=SeoJobResponse)
def get_seo_job(job_id: str, current_user: User = Depends(get_current_user)):
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id, Job.job_type == "seo").first()
        if not job:
            raise HTTPException(status_code=404, detail="SEO job not found")
        if job.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied")
        return _to_response(job, include_result=True)
    finally:
        db.close()
