"""Общие FastAPI-зависимости: текущий пользователь, админ."""

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.services import tokens


def _bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def current_user(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> User:
    token = _bearer(authorization)
    if not token:
        raise HTTPException(401, "not_authenticated")
    try:
        payload = tokens.verify(token, "session")
    except tokens.TokenError as e:
        raise HTTPException(401, "invalid_token") from e
    user = db.get(User, payload["uid"])
    if user is None or user.deleted_at is not None:
        raise HTTPException(401, "user_not_found")
    return user


def optional_user(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> User | None:
    """Как current_user, но без токена возвращает None (для публичных страниц с персональной ценой)."""
    if not _bearer(authorization):
        return None
    try:
        return current_user(authorization, db)
    except HTTPException:
        return None


def require_admin(authorization: str | None = Header(None)) -> None:
    token = _bearer(authorization)
    try:
        tokens.verify(token or "", "admin")
    except tokens.TokenError as e:
        raise HTTPException(401, "admin_required") from e
