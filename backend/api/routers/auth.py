"""
api/routers/auth.py

POST /auth/signup  — create account, returns JWT
POST /auth/login   — validate credentials, returns JWT
GET  /auth/me      — returns current user info
"""

import base64
import hashlib
import logging
import secrets
from datetime import datetime, timedelta

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from api.middleware.auth import get_current_user
from api.middleware.rate_limiter import limiter
from config import settings
from db.database import SessionLocal
from db.models import User
from utils.email import send_email

log = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _normalize(password: str) -> bytes:
    # SHA-256 pre-hash so bcrypt's 72-byte limit is never reached
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    return base64.b64encode(digest)  # 44 ASCII bytes — always under 72


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_normalize(password), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(_normalize(plain), hashed.encode("utf-8"))


def create_token(user_id: str, email: str) -> str:
    from jose import jwt
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.utcnow() + timedelta(hours=settings.JWT_EXPIRE_HOURS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


# ── Schemas ───────────────────────────────────────────────────────────────────

class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, description="Minimum 8 characters")


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class AuthResponse(BaseModel):
    token: str
    user_id: str
    email: str
    tier: str


class UserResponse(BaseModel):
    user_id: str
    email: str
    tier: str
    webhook_url: str | None
    created_at: str


class UpdateProfileRequest(BaseModel):
    webhook_url: str | None = Field(None, description="URL to POST job events to")


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=8)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/signup", response_model=AuthResponse, status_code=201)
@limiter.limit("10/hour")
def signup(request: Request, req: SignupRequest):
    db: Session = SessionLocal()
    try:
        if not settings.ALLOW_SIGNUP and db.query(User).first() is not None:
            raise HTTPException(status_code=403, detail="Sign-ups are disabled on this instance.")
        if db.query(User).filter(User.email == req.email).first():
            raise HTTPException(status_code=409, detail="Email already registered")

        user = User(
            email=req.email,
            password_hash=hash_password(req.password),
            tier="free",
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        if not _send_welcome_email(user.email):
            log.warning("Welcome email not sent to %s", user.email)

        return AuthResponse(
            token=create_token(user.id, user.email),
            user_id=user.id,
            email=user.email,
            tier=user.tier,
        )
    finally:
        db.close()


@router.post("/login", response_model=AuthResponse)
@limiter.limit("20/minute")
def login(request: Request, req: LoginRequest):
    db: Session = SessionLocal()
    try:
        user = db.query(User).filter(User.email == req.email).first()
        if not user or not verify_password(req.password, user.password_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Account is disabled")

        return AuthResponse(
            token=create_token(user.id, user.email),
            user_id=user.id,
            email=user.email,
            tier=user.tier,
        )
    finally:
        db.close()


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)):
    return UserResponse(
        user_id=user.id,
        email=user.email,
        tier=user.tier,
        webhook_url=user.webhook_url,
        created_at=user.created_at.isoformat(),
    )


@router.post("/forgot-password", status_code=200)
@limiter.limit("5/hour")
def forgot_password(request: Request, req: ForgotPasswordRequest):
    db: Session = SessionLocal()
    try:
        user = db.query(User).filter(User.email == req.email).first()
        if not user:
            # Don't reveal whether the email exists
            return {"message": "If that email is registered, you will receive a reset link."}

        token = secrets.token_urlsafe(32)
        user.reset_token = token
        user.reset_token_expires_at = datetime.utcnow() + timedelta(hours=1)
        db.commit()

        reset_url = f"{settings.FRONTEND_URL}/reset-password?token={token}"

        if not _send_reset_email(user.email, reset_url):
            # Dev fallback: log the link so it's accessible without SMTP
            log.warning("Reset email not sent — link: %s", reset_url)

        return {"message": "If that email is registered, you will receive a reset link."}
    finally:
        db.close()


@router.post("/reset-password", status_code=200)
def reset_password(req: ResetPasswordRequest):
    db: Session = SessionLocal()
    try:
        user = db.query(User).filter(User.reset_token == req.token).first()
        if not user or not user.reset_token_expires_at:
            raise HTTPException(status_code=400, detail="Invalid or expired reset token.")
        if datetime.utcnow() > user.reset_token_expires_at:
            raise HTTPException(status_code=400, detail="Reset token has expired. Please request a new one.")

        user.password_hash = hash_password(req.new_password)
        user.reset_token = None
        user.reset_token_expires_at = None
        db.commit()
        return {"message": "Password updated successfully. You can now log in."}
    finally:
        db.close()


def _send_reset_email(to_email: str, reset_url: str) -> bool:
    html = f"""
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px">
      <h2 style="color:#7c3aed">Reset your password</h2>
      <p style="color:#555">Click the button below to set a new password. This link expires in 1 hour.</p>
      <a href="{reset_url}"
         style="display:inline-block;background:#7c3aed;color:white;padding:12px 28px;
                border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0">
        Reset password
      </a>
      <p style="color:#999;font-size:12px;margin-top:24px">
        If you didn't request this, ignore this email — your account is safe.
      </p>
    </div>
    """
    return send_email(to_email, f"Reset your {settings.APP_NAME} password", html)


def _send_welcome_email(to_email: str) -> bool:
    create_url = f"{settings.FRONTEND_URL}/create"
    html = f"""
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#333">
      <h2 style="color:#7c3aed;margin-bottom:4px">Welcome to {settings.APP_NAME} 🎉</h2>
      <p style="color:#555">
        Your account is ready. Give it a topic, an article, or a YouTube link, and in a few
        minutes you'll have a publish-ready Short — script, scenes, voiceover, and edit.
      </p>
      <a href="{create_url}"
         style="display:inline-block;background:#7c3aed;color:white;padding:12px 28px;
                border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0">
        Create your first video
      </a>
    </div>
    """
    return send_email(to_email, f"Welcome to {settings.APP_NAME} 🎉", html)


@router.patch("/me", response_model=UserResponse)
def update_profile(req: UpdateProfileRequest, user: User = Depends(get_current_user)):

    db: Session = SessionLocal()
    try:
        db_user = db.query(User).filter(User.id == user.id).first()
        if not db_user:
            raise HTTPException(status_code=404, detail="User not found")

        db_user.webhook_url = req.webhook_url
        db.commit()
        db.refresh(db_user)

        return UserResponse(
            user_id=db_user.id,
            email=db_user.email,
            tier=db_user.tier,
            webhook_url=db_user.webhook_url,
            created_at=db_user.created_at.isoformat(),
        )
    finally:
        db.close()
