from collections import deque
import threading
import time

from fastapi import HTTPException, Request, status

_MAX_KEYS = 10_000
_lock = threading.Lock()
_buckets: dict[str, deque[float]] = {}


def _client_ip(request: Request) -> str:
    # Cloudflare and Render pass the caller IP in CF-Connecting-IP / X-Forwarded-For.
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        return cf_ip
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _prune_locked(now: float, cutoff: float) -> None:
    if len(_buckets) <= _MAX_KEYS:
        return
    stale = [k for k, dq in _buckets.items() if not dq or dq[-1] < cutoff]
    for k in stale:
        del _buckets[k]
    if len(_buckets) > _MAX_KEYS:
        _buckets.clear()


def enforce_rate_limit(
    request: Request,
    bucket: str,
    max_requests: int,
    window_seconds: int,
    user_id: str | None = None,
) -> None:
    """Enforce a bounded sliding-window limit per client IP and optional user."""
    now = time.monotonic()
    cutoff = now - window_seconds
    keys = [f"{bucket}:ip:{_client_ip(request)}"]
    if user_id:
        keys.append(f"{bucket}:user:{user_id}")

    with _lock:
        _prune_locked(now, cutoff)
        queues: list[deque[float]] = []
        for key in keys:
            dq = _buckets.get(key)
            if dq is None:
                dq = deque()
                _buckets[key] = dq
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= max_requests:
                retry_after = max(1, int(dq[0] + window_seconds - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            queues.append(dq)
        for dq in queues:
            dq.append(now)


def reset_rate_limits() -> None:
    """Clear in-memory buckets. Used by tests so one suite cannot starve another."""
    with _lock:
        _buckets.clear()
