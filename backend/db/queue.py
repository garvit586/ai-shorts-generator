"""
db/queue.py

All queue operations go through here.
Swap point: replace this file's internals with Redis/Celery later
without touching any other module.
"""

from datetime import datetime, date
from typing import Optional

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from db.database import SessionLocal
from db.models import Job, Usage
from config import settings


# ── Enqueue ───────────────────────────────────────────────────────────────────

def enqueue(
    topic: str,
    job_type: str = "video",
    content_mode: str = "custom",
    language: str = "en",
    voice: str | None = None,
    youtube_upload: bool = False,
    aspect_ratio: str = "9:16",
    video_style: str = "cinematic",
    source_url: str | None = None,
    user_id: str | None = None,
    priority: int = 0,
) -> Job:
    db: Session = SessionLocal()
    try:
        job = Job(
            job_type=job_type,
            topic=topic,
            content_mode=content_mode,
            language=language,
            voice=voice or settings.DEFAULT_VOICE,
            youtube_upload=youtube_upload,
            aspect_ratio=aspect_ratio,
            video_style=video_style,
            source_url=source_url,
            user_id=user_id,
            priority=priority,
            status="queued",
            queued_at=datetime.utcnow(),
        )
        db.add(job)
        if user_id:
            _increment_usage(db, user_id)
        db.commit()
        db.refresh(job)
        return job
    finally:
        db.close()


# ── Worker picks next job ─────────────────────────────────────────────────────

def get_next_job() -> Optional[Job]:
    """
    Pick the next queued job (highest priority, then oldest queued_at).
    Uses a conditional UPDATE so only one worker claims the job even if
    multiple workers poll simultaneously (SQLite doesn't support SKIP LOCKED).
    Swap to with_for_update(skip_locked=True) when migrating to PostgreSQL.
    """
    db: Session = SessionLocal()
    try:
        job = (
            db.query(Job)
            .filter(Job.status == "queued")
            .order_by(Job.priority.desc(), Job.queued_at.asc())
            .first()
        )
        if not job:
            return None

        # Atomic claim: only succeeds if another worker hasn't already taken it
        claimed = (
            db.query(Job)
            .filter(Job.id == job.id, Job.status == "queued")
            .update({"status": "processing_llm", "started_at": datetime.utcnow()})
        )
        db.commit()

        if claimed == 0:
            return None  # another worker got there first

        db.refresh(job)
        return job
    except Exception:
        db.rollback()
        return None
    finally:
        db.close()


# ── Status updates ────────────────────────────────────────────────────────────

def update_status(job_id: str, status: str) -> None:
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if job:
            job.status = status
            db.commit()
    finally:
        db.close()


def mark_done(job_id: str, video_path: str, youtube_url: str | None = None) -> None:
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if job:
            job.status = "done"
            job.finished_at = datetime.utcnow()
            job.video_path = video_path
            job.youtube_url = youtube_url
            job.error_message = None
            db.commit()
    finally:
        db.close()


def mark_failed(job_id: str, error: str, retry: bool = True) -> None:
    """Fail a job. With retry=True it is re-queued until MAX_RETRIES is reached;
    with retry=False (permanent errors, timeouts) it fails immediately."""
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if job:
            if job.status in ("done", "failed"):
                return  # already finalized (e.g. by the timeout watchdog)
            job.retry_count += 1
            if not retry or job.retry_count >= settings.MAX_RETRIES:
                job.status = "failed"
                job.finished_at = datetime.utcnow()
                job.error_message = error[:1000]
                if job.user_id:
                    _decrement_usage(db, job.user_id)
            else:
                job.status = "queued"   # re-queue for retry — don't surface the internal
                job.started_at = None   # error to the user, it's already logged server-side
                job.error_message = None
            db.commit()
    finally:
        db.close()


# ── Startup recovery ─────────────────────────────────────────────────────────

def recover_stuck_jobs() -> int:
    """
    Mark all processing_* jobs as failed on startup.
    Called once when the worker pool starts so jobs orphaned by a crash or
    Docker restart don't spin the frontend polling loop forever.
    Returns the number of jobs recovered.
    """
    db: Session = SessionLocal()
    try:
        count = (
            db.query(Job)
            .filter(Job.status.like("processing_%"))
            .update(
                {
                    "status": "failed",
                    "finished_at": datetime.utcnow(),
                    "error_message": "Worker restarted while job was in progress. Please retry.",
                },
                synchronize_session=False,
            )
        )
        db.commit()
        return count
    except Exception:
        db.rollback()
        return 0
    finally:
        db.close()


# ── Queue stats (for rate limiting checks in API) ─────────────────────────────

def get_queue_depth() -> int:
    """Number of jobs currently queued (not yet picked by a worker)."""
    db: Session = SessionLocal()
    try:
        return db.query(func.count(Job.id)).filter(Job.status == "queued").scalar() or 0
    finally:
        db.close()


def get_active_count() -> int:
    """Number of jobs currently being processed."""
    db: Session = SessionLocal()
    try:
        return (
            db.query(func.count(Job.id))
            .filter(Job.status.like("processing_%"))
            .scalar() or 0
        )
    finally:
        db.close()


def get_user_active_count(user_id: str) -> int:
    """Number of jobs a specific user currently has in-flight."""
    db: Session = SessionLocal()
    try:
        return (
            db.query(func.count(Job.id))
            .filter(and_(Job.user_id == user_id, Job.status.like("processing_%")))
            .scalar() or 0
        )
    finally:
        db.close()


def get_queue_position(job_id: str) -> int:
    """How many queued jobs are ahead of this one (0-indexed)."""
    db: Session = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if not job or job.status != "queued":
            return 0
        ahead = (
            db.query(func.count(Job.id))
            .filter(
                and_(
                    Job.status == "queued",
                    Job.priority >= job.priority,
                    Job.queued_at < job.queued_at,
                )
            )
            .scalar() or 0
        )
        return ahead
    finally:
        db.close()


# ── Usage tracking ────────────────────────────────────────────────────────────

def get_today_usage(user_id: str) -> int:
    db: Session = SessionLocal()
    try:
        today = date.today().isoformat()
        row = (
            db.query(Usage)
            .filter(and_(Usage.user_id == user_id, Usage.date == today))
            .first()
        )
        return row.job_count if row else 0
    finally:
        db.close()


def _increment_usage(db: Session, user_id: str) -> None:
    today = date.today().isoformat()
    row = (
        db.query(Usage)
        .filter(and_(Usage.user_id == user_id, Usage.date == today))
        .first()
    )
    if row:
        row.job_count += 1
    else:
        db.add(Usage(user_id=user_id, date=today, job_count=1))


def _decrement_usage(db: Session, user_id: str) -> None:
    today = date.today().isoformat()
    row = (
        db.query(Usage)
        .filter(and_(Usage.user_id == user_id, Usage.date == today))
        .first()
    )
    if row and row.job_count > 0:
        row.job_count -= 1
