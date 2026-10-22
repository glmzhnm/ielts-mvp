"""Внутренние эндпоинты для бота (общий секрет BOT_INTERNAL_TOKEN в заголовке X-Bot-Token)."""

import hmac

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import MockSession, User
from app.payments.service import paid_mocks_available
from app.services.notify import share_url


def bot_auth(x_bot_token: str = Header("")) -> None:
    expected = get_settings().bot_internal_token
    if not expected or not hmac.compare_digest(x_bot_token.encode(), expected.encode()):
        raise HTTPException(401, "bad_bot_token")


router = APIRouter(prefix="/api/internal/bot", tags=["internal"], dependencies=[Depends(bot_auth)])


@router.get("/last-result")
def last_result(telegram_id: int, db: Session = Depends(get_db)) -> dict:
    user = db.scalar(select(User).where(User.telegram_id == telegram_id))
    if user is None:
        return {"found": False, "locale": None}
    s = db.scalar(
        select(MockSession)
        .where(MockSession.user_id == user.id, MockSession.status == "scored")
        .order_by(MockSession.started_at.desc())
    )
    if s is None or s.score is None:
        return {
            "found": False,
            "locale": user.locale,
            "mocks_left": user.free_mocks_left + paid_mocks_available(user),
        }
    sc = s.score
    return {
        "found": True,
        "session_id": s.id,
        "overall": sc.overall,
        "fluency": sc.fluency,
        "lexical": sc.lexical,
        "grammar": sc.grammar,
        "pronunciation": sc.pronunciation,
        "share_url": share_url(sc.overall, user.locale),
        "locale": user.locale,
        "mocks_left": user.free_mocks_left + paid_mocks_available(user),
    }
