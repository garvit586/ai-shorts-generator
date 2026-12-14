"""
api/middleware/auth.py

JWT validation helpers used as FastAPI dependencies.

  get_current_user  — raises 401 if token missing or invalid (protected routes)
  get_optional_user — returns None if no token (routes that work with/without auth)
"""

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import settings
from db.database import SessionLocal
from db.models import User

_bearer = HTTPBearer(auto_error=False)


def _decode_token(token: str) -> dict:
    from jose import JWTError, jwt
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid token: {exc}")


def _fetch_user(user_id: str) -> User:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            raise HTTPException(status_code=401, detail="User not found or disabled")
        return user
    finally:
        db.close()


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(_bearer)) -> User:
    """Dependency — raises 401 if not authenticated."""
    if not credentials:
        raise HTTPException(status_code=401, detail="Authorization header missing")
    payload = _decode_token(credentials.credentials)
    return _fetch_user(payload["sub"])


def get_optional_user(credentials: HTTPAuthorizationCredentials = Depends(_bearer)) -> User | None:
    """Dependency — returns None if no token provided (anonymous allowed)."""
    if not credentials:
        return None
    try:
        payload = _decode_token(credentials.credentials)
        return _fetch_user(payload["sub"])
    except HTTPException:
        return None
