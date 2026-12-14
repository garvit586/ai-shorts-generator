"""
worker/pool.py

Runs N worker threads that continuously poll the DB queue and execute jobs.
Start with: python -m worker.pool

Swap point: replace DB polling with Celery worker later.
"""

from __future__ import annotations

import logging
import sys
import threading
import time

from config import settings
from db.queue import get_next_job, recover_stuck_jobs
from worker.runner import run_job

log = logging.getLogger(__name__)


def _worker_loop(worker_id: int, stop_event: threading.Event) -> None:
    log.info("Worker %d started", worker_id)
    while not stop_event.is_set():
        try:
            job = get_next_job()
            if job:
                log.info("Worker %d picked job %s — %r", worker_id, job.id, job.topic)
                run_job(job)
            else:
                time.sleep(settings.POLL_INTERVAL)
        except Exception as exc:
            log.exception("Worker %d unexpected error: %s", worker_id, exc)
            time.sleep(settings.POLL_INTERVAL)
    log.info("Worker %d stopped", worker_id)


def start_pool(n: int | None = None) -> None:
    """Start N worker threads and block until KeyboardInterrupt."""
    n = n or settings.MAX_WORKERS

    recovered = recover_stuck_jobs()
    if recovered:
        log.warning("Recovered %d stuck job(s) from previous run — marked as failed", recovered)

    stop_event = threading.Event()
    threads: list[threading.Thread] = []

    for i in range(n):
        t = threading.Thread(
            target=_worker_loop,
            args=(i + 1, stop_event),
            daemon=True,
            name=f"worker-{i+1}",
        )
        t.start()
        threads.append(t)

    log.info("Worker pool started with %d workers (polling every %ds)", n, settings.POLL_INTERVAL)

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        log.info("Shutting down worker pool…")
        stop_event.set()
        for t in threads:
            t.join(timeout=10)
        log.info("Worker pool stopped")


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent.parent))

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    )

    from db.database import init_db
    init_db()

    workers = int(sys.argv[1]) if len(sys.argv) > 1 else settings.MAX_WORKERS
    start_pool(workers)
