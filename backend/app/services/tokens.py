"""Подписанные токены без внешних библиотек: base64url(json) + "." + base64url(HMAC-SHA256).

purpose разделяет назначения: токен ссылки сброса пароля нельзя использовать как сессионный и наоборот.
"""

import base64
import hashlib
import hmac
import json
import time

from app.config import get_settings

SESSION_TTL = 60 * 60 * 24 * 30  # 30 дней
RESET_TTL = 60 * 30
HANDOFF_TTL = 60 * 3
ADMIN_TTL = 60 * 60 * 12
IMPERSONATE_TTL = 60 * 60 * 2  # сессия админа «под пользователем»


class TokenError(Exception):
    pass


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sig(body: str) -> str:
    key = get_settings().secret_key.encode()
    return _b64(hmac.new(key, body.encode(), hashlib.sha256).digest())


def sign(purpose: str, data: dict, ttl: int) -> str:
    payload = {"p": purpose, "exp": int(time.time()) + ttl, **data}
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    return f"{body}.{_sig(body)}"


def verify(token: str, purpose: str) -> dict:
    try:
        body, sig = token.split(".", 1)
    except ValueError as e:
        raise TokenError("malformed") from e
    if not hmac.compare_digest(sig, _sig(body)):
        raise TokenError("bad signature")
    payload = json.loads(_unb64(body))
    if payload.get("p") != purpose:
        raise TokenError("wrong purpose")
    if payload.get("exp", 0) < time.time():
        raise TokenError("expired")
    return payload
