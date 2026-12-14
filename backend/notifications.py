"""
notifications.py

Sends notifications when a job completes — email and/or webhook.
Both are optional: if not configured they silently skip.

Email:  SMTP (works with Gmail, Outlook, any SMTP provider)
Webhook: HTTP POST to a user-configured URL
"""

from __future__ import annotations

import json
import logging
import urllib.request

from config import settings
from utils.email import send_email

log = logging.getLogger(__name__)


# ── Email ──────────────────────────────────────────────────────────────────────

def send_email_notification(to_email: str, job_id: str, topic: str, youtube_url: str | None) -> None:
    api_base = settings.APP_BASE_URL or "http://localhost:8000"
    download_url = f"{api_base}/jobs/{job_id}/download"

    subject = f"Your video is ready: {topic[:50]}"

    html = f"""
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
      <h2 style="color:#7c3aed;margin-bottom:4px">Your video is ready!</h2>
      <p style="color:#555;margin-top:0">Topic: <strong>{topic}</strong></p>

      <a href="{download_url}"
         style="display:inline-block;background:#7c3aed;color:white;padding:12px 24px;
                border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0">
        Download MP4
      </a>

      {"<p><a href='" + youtube_url + "' style='color:#e00'>View on YouTube</a></p>" if youtube_url else ""}

      <p style="color:#999;font-size:12px;margin-top:24px">
        {settings.APP_NAME} &mdash; AI-powered YouTube Shorts generator
      </p>
    </div>
    """

    if send_email(to_email, subject, html):
        log.info("Email sent to %s for job %s", to_email, job_id)
    else:
        log.warning("Email notification failed for job %s (see warning above)", job_id)


# ── Webhook ────────────────────────────────────────────────────────────────────

def send_webhook_notification(webhook_url: str, job_id: str, topic: str, status: str, youtube_url: str | None) -> None:
    payload = json.dumps({
        "event": "job.completed" if status == "done" else "job.failed",
        "job_id": job_id,
        "topic": topic,
        "status": status,
        "youtube_url": youtube_url,
        "download_url": f"{settings.APP_BASE_URL or 'http://localhost:8000'}/jobs/{job_id}/download",
    }).encode()

    req = urllib.request.Request(
        webhook_url,
        data=payload,
        headers={"Content-Type": "application/json", "User-Agent": "VidGenAI-Webhook/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            pass
        log.info("Webhook sent to %s for job %s", webhook_url, job_id)
    except Exception as exc:
        log.warning("Webhook notification failed for job %s: %s", job_id, exc)


# ── Unified dispatcher ─────────────────────────────────────────────────────────

def notify_job_done(job_id: str, topic: str, user_id: str | None, youtube_url: str | None) -> None:
    """Call after a job completes. Looks up user to get email + webhook URL."""
    if not user_id:
        return

    from db.database import SessionLocal
    from db.models import User

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return
        send_email_notification(user.email, job_id, topic, youtube_url)
        if user.webhook_url:
            send_webhook_notification(user.webhook_url, job_id, topic, "done", youtube_url)
    finally:
        db.close()


def notify_job_failed(job_id: str, topic: str, user_id: str | None, error: str) -> None:
    """Call when a job fails. Sends webhook only (no email for failures)."""
    if not user_id:
        return

    from db.database import SessionLocal
    from db.models import User

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user and user.webhook_url:
            send_webhook_notification(user.webhook_url, job_id, topic, "failed", None)
    finally:
        db.close()
