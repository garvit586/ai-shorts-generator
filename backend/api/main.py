"""
api/main.py

FastAPI application entry point.
Run with: uvicorn api.main:app --reload --port 8000
"""

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from api.middleware.rate_limiter import limiter
from api.routers import article, auth, jobs, seo, shorts
from config import settings
from db.database import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s - %(message)s",
)

app = FastAPI(
    title="AI Video SaaS",
    description="Generate YouTube Shorts from any topic using AI",
    version="0.2.0",
)

# Attach slowapi limiter
app.state.limiter = limiter

# Return 429 JSON on rate limit exceeded
@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"detail": f"Rate limit exceeded. {exc.detail}"},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(jobs.router)
app.include_router(seo.router)
app.include_router(article.router)
app.include_router(shorts.router)


@app.on_event("startup")
def on_startup():
    log = logging.getLogger(__name__)
    try:
        init_db()
        log.info("Database initialized")
    except Exception as exc:
        log.error("Database init failed — app will start but DB calls will error: %s", exc)


@app.get("/health")
def health():
    from db.queue import get_active_count, get_queue_depth
    return {
        "status": "ok",
        "queue_depth": get_queue_depth(),
        "active_jobs": get_active_count(),
    }
