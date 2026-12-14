"""
api/middleware/rate_limiter.py

IP-level rate limiting via slowapi.
Swap point: pass a Redis connection string to Limiter() for distributed limiting later.
"""

from slowapi import Limiter
from slowapi.util import get_remote_address

# Keyed by client IP — swap storage_uri to Redis URL in production
# e.g. Limiter(key_func=get_remote_address, storage_uri="redis://localhost:6379")
limiter = Limiter(key_func=get_remote_address)
