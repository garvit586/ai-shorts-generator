from datetime import datetime
from uuid import uuid4

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String

from db.database import Base


def _uuid() -> str:
    return str(uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=_uuid)
    email = Column(String, unique=True, nullable=False, index=True)
    password_hash = Column(String, nullable=False)
    tier = Column(String, default="free")       # free | pro
    is_active = Column(Boolean, default=True)
    webhook_url = Column(String, nullable=True)
    reset_token = Column(String, nullable=True)
    reset_token_expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Job(Base):
    __tablename__ = "jobs"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, ForeignKey("users.id"), nullable=True)  # nullable in Phase 1

    # Job type — controls which runner handles it
    job_type = Column(String, default="video")        # video | seo | article | shorts

    # Input
    topic = Column(String, nullable=False)
    source_url = Column(String, nullable=True)           # article/youtube URL for non-topic jobs

    # Shorts-specific options (job_type="shorts")
    shorts_count = Column(Integer, default=3)
    shorts_max_dur = Column(Integer, default=60)
    shorts_caption_style = Column(String, default="bold")
    content_mode = Column(String, default="custom")   # custom | trending | structured
    language = Column(String, default="en")
    voice = Column(String, default="en-IN-PrabhatNeural")
    youtube_upload = Column(Boolean, default=False)
    aspect_ratio = Column(String, default="9:16")     # 9:16 | 16:9 | 1:1
    video_style = Column(String, default="cinematic") # cinematic | documentary | minimal | energetic

    # Queue state
    # queued → processing_llm → processing_tts → processing_images
    #       → processing_compose → processing_upload → done | failed
    status = Column(String, default="queued", index=True)
    priority = Column(Integer, default=0)            # higher = picked first

    # Timing
    queued_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True)

    # Result
    video_path = Column(String, nullable=True)
    youtube_url = Column(String, nullable=True)

    # Failure
    retry_count = Column(Integer, default=0)
    error_message = Column(String, nullable=True)


class Usage(Base):
    """Tracks per-user daily job count for rate limiting."""
    __tablename__ = "usage"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    date = Column(String, nullable=False)              # ISO date: "2026-07-06"
    job_count = Column(Integer, default=0)
