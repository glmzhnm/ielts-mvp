"""Отписка от напоминаний о моках — по ссылке из письма или кнопке в Telegram, без входа в аккаунт."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.db import get_db
from app.i18n import tr
from app.models import User
from app.services import tokens

router = APIRouter(prefix="/api/reminders", tags=["reminders"])


@router.get("/unsubscribe", response_class=HTMLResponse)
def unsubscribe(token: str, db: Session = Depends(get_db)):
    try:
        uid = tokens.verify(token, "unsub")["uid"]
    except (tokens.TokenError, KeyError, ValueError) as e:
        raise HTTPException(400, "invalid link") from e
    user = db.get(User, uid)
    if user is None:
        raise HTTPException(404, "user not found")
    user.reminders_opt_out = True
    db.commit()
    text = tr("remind.unsubscribed", user.locale)
    return (
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>Speakmo</title><p style="font:18px system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem">{text}</p>'
    )
