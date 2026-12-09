"""Pydantic-схемы ответов API, общие для нескольких роутеров."""

from datetime import datetime

from pydantic import BaseModel

from app.models import User
from app.payments.service import paid_mocks_available


class UserOut(BaseModel):
    id: int
    name: str | None
    email: str | None
    telegram_id: int | None
    free_mocks_left: int
    paid_mocks_left: int
    paid_mocks_expire_at: datetime | None
    consent_recordings: bool
    consent_at: datetime | None
    locale: str
    has_password: bool = False


def user_out(u: User) -> UserOut:
    return UserOut(
        id=u.id,
        name=u.name,
        email=u.email,
        telegram_id=u.telegram_id,
        free_mocks_left=u.free_mocks_left,
        paid_mocks_left=paid_mocks_available(u),
        paid_mocks_expire_at=u.paid_mocks_expire_at if paid_mocks_available(u) else None,
        consent_recordings=u.consent_recordings,
        consent_at=u.consent_at,
        locale=u.locale or "ru",
        has_password=bool(u.password_hash),
    )
