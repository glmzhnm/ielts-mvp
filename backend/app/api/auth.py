"""Авторизация: Telegram initData, email magic link, Google, перенос сессии во внешний браузер."""

import logging
import re
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.i18n import request_locale, tr
from app.models import User
from app.schemas import UserOut, user_out
from app.services import mailer, ratelimit, tokens
from app.services.telegram_auth import InitDataError, validate_init_data

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger(__name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthResult(BaseModel):
    token: str
    user: UserOut


def _session(user: User) -> AuthResult:
    return AuthResult(token=tokens.sign("session", {"uid": user.id}, tokens.SESSION_TTL), user=user_out(user))


def _new_user(**fields) -> User:
    # Бесплатный мок выдаётся один раз при создании аккаунта. Аккаунт уникален по telegram_id/email,
    # поэтому один telegram_id или email = один бесплатный мок.
    return User(free_mocks_left=get_settings().free_mocks, paid_mocks_left=0, **fields)


# --- Telegram ---------------------------------------------------------------------------------


class TelegramIn(BaseModel):
    init_data: str


@router.post("/telegram", response_model=AuthResult)
def auth_telegram(body: TelegramIn, request: Request, db: Session = Depends(get_db)):
    ratelimit.enforce(f"auth_tg:{ratelimit.client_ip(request)}", 30, 60)
    try:
        tg = validate_init_data(body.init_data, get_settings().telegram_bot_token)
    except InitDataError as e:
        raise HTTPException(401, f"telegram_auth_failed: {e}") from e
    user = db.scalar(select(User).where(User.telegram_id == tg["id"]))
    name = " ".join(x for x in [tg.get("first_name"), tg.get("last_name")] if x) or None
    if user is None:
        user = _new_user(telegram_id=tg["id"], locale=request_locale(request, tg.get("language_code")))
        db.add(user)
    user.name = user.name or name
    user.telegram_username = tg.get("username") or user.telegram_username
    db.commit()
    return _session(user)


# --- Email magic link -------------------------------------------------------------------------


class EmailIn(BaseModel):
    email: str
    next: str | None = None


@router.post("/email/request")
def email_request(body: EmailIn, request: Request) -> dict:
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email) or len(email) > 320:
        raise HTTPException(400, "invalid_email")
    ratelimit.enforce(f"magic_ip:{ratelimit.client_ip(request)}", 10, 3600)
    ratelimit.enforce(f"magic_email:{email}", 5, 3600)
    s = get_settings()
    token = tokens.sign("magic", {"email": email}, tokens.MAGIC_TTL)
    link = f"{s.app_base_url}/auth/magic?token={token}"
    if body.next and body.next.startswith("/"):
        link += f"&next={quote(body.next)}"
    loc = request_locale(request)
    mailer.send_email(email, tr("email.subject", loc), tr("email.body", loc, link=link))
    log.info("magic link for %s: %s", email, link)
    result: dict = {"sent": True}
    if not s.is_prod and not s.smtp_host:
        result["dev_link"] = link  # для разработки: ссылка прямо в ответе, чтобы не лезть в логи
    return result


class TokenIn(BaseModel):
    token: str


@router.post("/email/verify", response_model=AuthResult)
def email_verify(body: TokenIn, request: Request, db: Session = Depends(get_db)):
    try:
        payload = tokens.verify(body.token, "magic")
    except tokens.TokenError as e:
        raise HTTPException(401, "invalid_or_expired_link") from e
    email = payload["email"]
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = _new_user(email=email, locale=request_locale(request))
        db.add(user)
        db.commit()
    return _session(user)


# --- Google -----------------------------------------------------------------------------------


class GoogleIn(BaseModel):
    credential: str  # ID token от Google Identity Services


def verify_google_id_token(credential: str) -> dict:
    """Проверка через tokeninfo-эндпоинт Google: без дополнительных библиотек, ценой одного запроса."""
    r = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": credential}, timeout=10)
    if r.status_code != 200:
        raise HTTPException(401, "google_auth_failed")
    return r.json()


@router.post("/google", response_model=AuthResult)
def auth_google(body: GoogleIn, request: Request, db: Session = Depends(get_db)):
    s = get_settings()
    if not s.google_client_id:
        raise HTTPException(400, "google_not_configured")
    ratelimit.enforce(f"auth_google:{ratelimit.client_ip(request)}", 30, 60)
    info = verify_google_id_token(body.credential)
    if info.get("aud") != s.google_client_id or str(info.get("email_verified")).lower() != "true":
        raise HTTPException(401, "google_auth_failed")
    email = info["email"].lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = _new_user(email=email, name=info.get("name"), locale=request_locale(request))
        db.add(user)
        db.commit()
    return _session(user)


# --- Перенос сессии во внешний браузер (если в WebView Telegram нет микрофона) ----------------


class HandoffIn(BaseModel):
    next: str = "/dashboard"


@router.post("/handoff")
def handoff_create(body: HandoffIn, user: User = Depends(current_user)) -> dict:
    nxt = body.next if body.next.startswith("/") else "/dashboard"
    token = tokens.sign("handoff", {"uid": user.id}, tokens.HANDOFF_TTL)
    return {"url": f"{get_settings().app_base_url}/auth/handoff?token={token}&next={quote(nxt)}"}


@router.post("/handoff/redeem", response_model=AuthResult)
def handoff_redeem(body: TokenIn, db: Session = Depends(get_db)):
    try:
        payload = tokens.verify(body.token, "handoff")
    except tokens.TokenError as e:
        raise HTTPException(401, "invalid_or_expired_link") from e
    user = db.get(User, payload["uid"])
    if user is None:
        raise HTTPException(401, "user_not_found")
    return _session(user)
