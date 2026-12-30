"""In-memory sliding-window rate limiter dependency."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


class SlidingWindowStore:
    """Thread-safe in-memory sliding window request counter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check_and_record(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limit_store = SlidingWindowStore()


def get_client_ip(request: Request) -> str:
    """Return direct client IP (avoid blindly trusting X-Forwarded-For unless behind proxy)."""
    return request.client.host if request.client else "unknown"


def rate_limit(scope: str, max_requests: int, window_seconds: int):
    """FastAPI dependency factory enforcing per-IP sliding-window rate limit."""

    def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return
        client_ip = get_client_ip(request)
        key = f"{scope}:{client_ip}"
        allowed, retry_after = rate_limit_store.check_and_record(
            key, max_requests, window_seconds
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Terlalu banyak permintaan. Silakan coba lagi beberapa saat.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency

