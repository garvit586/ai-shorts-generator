from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

from config import settings

_is_sqlite = settings.DATABASE_URL.startswith("sqlite")

if _is_sqlite:
    # API and worker are separate processes sharing one SQLite file.
    # check_same_thread=False: worker threads share the engine.
    # timeout: wait for a lock instead of failing with "database is locked".
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        settings.DATABASE_URL,
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")  # readers don't block the writer
        cur.execute("PRAGMA busy_timeout=30000")
        cur.close()
else:
    # Postgres. Strip sslmode from URL — pass it explicitly via connect_args so it
    # is never dropped by SQLAlchemy's URL parser, which can silently swallow
    # query params for some dialects/versions.
    _url = settings.DATABASE_URL.split("?")[0]
    engine = create_engine(
        _url,
        pool_pre_ping=True,
        pool_size=3,
        max_overflow=2,
        connect_args={"sslmode": "require"},
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """FastAPI dependency — yields a DB session and closes it after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables on first run."""
    from db import models  # noqa: F401 — ensures models are registered before create_all
    Base.metadata.create_all(bind=engine)
