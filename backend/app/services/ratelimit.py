"""Rate limiting: фиксированное окно на Redis (INCR + EXPIRE).

Если Redis недоступен (тесты, локальный запуск без docker) — счётчик в памяти процесса.
"""

import logging
import threading
import time

from fastapi import HTTPException, Request

from app.config import get_settings

log = logging.getLogger(__name__)

_mem: dict[str, tuple[int, float]] = {}
_mem_lock = threading.Lock()
_redis = None


def _get_redis():
    global _redis
    if _redis is None and get_settings().app_env != "test":
        try:
            import redis

            _redis = redis.Redis.from_url(get_settings().redis_url, socket_timeout=1)
            _redis.ping()
        except Exception as e:  # noqa: BLE001
            log.warning("ratelimit: redis unavailable (%s), using memory", e.__class__.__name__)
            _redis = False
    return _redis or None


def hit(key: str, limit: int, window_sec: int) -> bool:
    """True — запрос разрешён. False — лимит превышен."""
    r = _get_redis()
    if r is not None:
        k = f"rl:{key}:{int(time.time() // window_sec)}"
        n = r.incr(k)
        if n == 1:
            r.expire(k, window_sec)
        return n <= limit
    with _mem_lock:
        count, reset_at = _mem.get(key, (0, time.time() + window_sec))
        if time.time() > reset_at:
            count, reset_at = 0, time.time() + window_sec
        count += 1
        _mem[key] = (count, reset_at)
        return count <= limit


def reset_memory() -> None:
    _mem.clear()


def client_ip(request: Request) -> str:
    # За nginx настоящий IP в X-Forwarded-For (nginx сам перезаписывает заголовок, см. DEPLOY.md)
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


def enforce(key: str, limit: int, window_sec: int) -> None:
    if not hit(key, limit, window_sec):
        raise HTTPException(429, "too_many_requests")
