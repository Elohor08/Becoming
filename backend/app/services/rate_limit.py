"""Simple per-IP rate limits for sign-in endpoints.

Counts live in this process's memory, which is right for a single server.
If the backend ever runs on several servers, move this to a shared store.
"""

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

from app.config import settings

_hits: dict[str, deque] = defaultdict(deque)


def client_ip(request: Request) -> str:
    # Render and most hosts put the visitor's address first in X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limit(name: str, limit: int, window_seconds: int):
    """FastAPI dependency: at most `limit` requests per `window_seconds` per IP."""

    async def check(request: Request) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return
        key = f"{name}:{client_ip(request)}"
        now = time.monotonic()
        hits = _hits[key]
        while hits and now - hits[0] > window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            retry_after = int(window_seconds - (now - hits[0])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many attempts. Please wait a minute and try again.",
                headers={"Retry-After": str(retry_after)},
            )
        hits.append(now)

    return check


def reset_all() -> None:
    """Used by tests."""
    _hits.clear()
