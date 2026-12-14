import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

_BASE = Path(__file__).parent


def _persistent_secret(path: Path) -> str:
    """Generate a random secret on first run and reuse it afterwards, so users
    don't have to invent a JWT_SECRET and can't accidentally ship a default one."""
    import secrets
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        value = secrets.token_hex(32)
        with open(path, "x", encoding="utf-8") as f:  # exclusive: API and worker may race
            f.write(value)
        return value
    except FileExistsError:
        import time
        for _ in range(20):  # the other process may not have finished writing yet
            existing = path.read_text(encoding="utf-8").strip()
            if existing:
                return existing
            time.sleep(0.05)
        raise RuntimeError(f"{path} is empty — delete it and restart")
    except OSError:
        return secrets.token_hex(32)  # read-only FS: sessions reset on restart


class Settings:
    # ── LLM ───────────────────────────────────────────────────────────────────
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    GEMINI_STT_MODEL: str = os.getenv("GEMINI_STT_MODEL", "gemini-2.0-flash")

    # ── Image generation (OpenAI / Azure OpenAI) ─────────────────────────────
    AZURE_OPENAI_KEY: str = os.getenv("OPENAI_API_KEY", "")
    AZURE_OPENAI_BASE: str = os.getenv("OPENAI_API_BASE", "").rstrip("/")
    AZURE_OPENAI_VERSION: str = os.getenv("OPENAI_API_VERSION", "2024-02-01")
    AZURE_OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-image-1")
    OPENAI_IMAGE_QUALITY: str = os.getenv("OPENAI_IMAGE_QUALITY", "low")  # low=$0.016 medium=$0.065 high=$0.19

    # ── FFmpeg ────────────────────────────────────────────────────────────────
    # Defaults assume ffmpeg/ffprobe are on PATH. Docker sets these automatically.
    FFMPEG_PATH: str = os.getenv("FFMPEG_PATH") or "ffmpeg"
    FFPROBE_PATH: str = os.getenv("FFPROBE_PATH") or "ffprobe"
    FONT_PATH: str = os.getenv("FONT_PATH") or (
        "C:/Windows/Fonts/Arial.ttf" if os.name == "nt"
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    )

    # ── Scene images ──────────────────────────────────────────────────────────
    SCENE_IMAGE_COUNT: int = int(os.getenv("SCENE_IMAGE_COUNT", "5"))  # set to 2 for testing

    # ── Video ─────────────────────────────────────────────────────────────────
    VIDEO_WIDTH: int = 1080
    VIDEO_HEIGHT: int = 1920
    VIDEO_FPS: int = 30
    VIDEO_MAX_DURATION: int = 59
    VIDEO_CRF: int = 20
    VIDEO_PRESET: str = "fast"

    # ── TTS ───────────────────────────────────────────────────────────────────
    DEFAULT_VOICE: str = os.getenv("DEFAULT_VOICE", "en-IN-PrabhatNeural")

    # ── Worker ────────────────────────────────────────────────────────────────
    MAX_WORKERS: int = int(os.getenv("MAX_WORKERS", "2"))
    JOB_TIMEOUT: int = int(os.getenv("JOB_TIMEOUT", "600"))   # seconds
    POLL_INTERVAL: int = int(os.getenv("POLL_INTERVAL", "3"))  # seconds
    MAX_RETRIES: int = 2

    # ── Usage limits (per user) ───────────────────────────────────────────────
    # Generous defaults for self-hosting — lower them if you share your instance.
    MAX_QUEUE_DEPTH: int = int(os.getenv("MAX_QUEUE_DEPTH", "50"))
    MAX_JOBS_PER_DAY: int = int(os.getenv("MAX_JOBS_PER_DAY", "100"))
    MAX_CONCURRENT_JOBS: int = int(os.getenv("MAX_CONCURRENT_JOBS", "2"))
    JOB_RATE_LIMIT: str = os.getenv("JOB_RATE_LIMIT", "60/hour")  # per IP, on job-creating endpoints

    # ── Storage ───────────────────────────────────────────────────────────────
    OUTPUTS_DIR: Path = Path(os.getenv("OUTPUTS_DIR", str(_BASE.parent / "outputs")))
    # SQLite by default (zero setup). Set DATABASE_URL to use Postgres instead.
    DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(_BASE.parent)))
    DATABASE_URL: str = os.getenv("DATABASE_URL") or f"sqlite:///{(DATA_DIR / 'db.sqlite3').as_posix()}"

    # ── Auth ──────────────────────────────────────────────────────────────────
    JWT_SECRET: str = os.getenv("JWT_SECRET") or _persistent_secret(DATA_DIR / ".jwt_secret")
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_HOURS: int = 24
    # Set to false after creating your own account to stop others from signing up.
    # The first account can always be created.
    ALLOW_SIGNUP: bool = os.getenv("ALLOW_SIGNUP", "true").strip().lower() in ("1", "true", "yes")

    # ── Web ───────────────────────────────────────────────────────────────────
    APP_NAME: str = os.getenv("APP_NAME", "Veelora")  # used in email subjects/footers
    CORS_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost").split(",") if o.strip()
    ]

    # ── Notifications (email) ─────────────────────────────────────────────────
    SMTP_HOST: str = os.getenv("SMTP_HOST", "")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM: str = os.getenv("SMTP_FROM", "")
    APP_BASE_URL: str = os.getenv("APP_BASE_URL", "http://localhost:8000")  # API's own base — used for links back to backend routes
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:3000")  # Next.js site — used for links users click (e.g. reset-password)

    # ── YouTube ───────────────────────────────────────────────────────────────
    YOUTUBE_CLIENT_SECRETS: str = os.getenv("YOUTUBE_CLIENT_SECRETS", "client_secrets.json")
    YOUTUBE_TOKEN_FILE: str = os.getenv("YOUTUBE_TOKEN_FILE", "youtube_token.json")
    YOUTUBE_PRIVACY: str = os.getenv("YOUTUBE_PRIVACY", "private")
    YOUTUBE_CATEGORY_ID: str = os.getenv("YOUTUBE_CATEGORY_ID", "22")
    # client_secrets.json / youtube_token.json is one shared YouTube channel for the
    # whole instance — only the user with this email may use youtube_upload.
    YOUTUBE_UPLOAD_EMAIL: str = os.getenv("YOUTUBE_UPLOAD_EMAIL", "")


settings = Settings()
