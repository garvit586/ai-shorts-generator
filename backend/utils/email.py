"""
utils/email.py

Shared SMTP sending helper — used by welcome, password-reset and job notification emails.
"""

import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from config import settings

log = logging.getLogger(__name__)


def send_email(to_email: str, subject: str, html: str, reply_to: str | None = None) -> bool:
    """Send an HTML email via SMTP. Returns True on success, False if SMTP isn't
    configured or sending failed — never raises, callers decide how to degrade."""
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        log.warning("SMTP not configured — email not sent (subject=%r, to=%s)", subject, to_email)
        return False

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.attach(MIMEText(html, "html"))

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as s:
            s.starttls()
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.sendmail(msg["From"], [to_email], msg.as_string())
        return True
    except Exception as exc:
        log.warning("Failed to send email to %s: %s", to_email, exc)
        return False
