"""Авторизация: Telegram initData, email + пароль (со сбросом по ссылке), перенос сессии во внешний браузер."""

import hashlib
import logging
import re
from urllib.parse import quote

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
from app.services import mailer, passwords, ratelimit, tokens
from app.services.telegram_auth import InitDataError, validate_init_data

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger(__name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthResult(BaseModel):
    token: str
    user: UserOut


def _session(user: User, ttl: int = tokens.SESSION_TTL) -> AuthResult:
    return AuthResult(token=tokens.sign("session", {"uid": user.id}, ttl), user=user_out(user))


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


# --- Email + пароль ---------------------------------------------------------------------------


def _clean_email(raw: str) -> str:
    email = raw.strip().lower()
    if not EMAIL_RE.match(email) or len(email) > 320:
        raise HTTPException(400, "invalid_email")
    return email


def _check_password(password: str) -> None:
    if not passwords.MIN_LEN <= len(password) <= passwords.MAX_LEN:
        raise HTTPException(400, "weak_password")


class RegisterIn(BaseModel):
    email: str
    password: str
    name: str


@router.post("/register", response_model=AuthResult)
def register(body: RegisterIn, request: Request, db: Session = Depends(get_db)):
    ratelimit.enforce(f"register_ip:{ratelimit.client_ip(request)}", 10, 3600)
    email = _clean_email(body.email)
    _check_password(body.password)
    name = " ".join(body.name.split())[:100]
    if not name:
        raise HTTPException(400, "name_required")
    if db.scalar(select(User).where(User.email == email)) is not None:
        # в т.ч. старые аккаунты без пароля (вход по ссылке/Google) — им «Забыли пароль?»
        raise HTTPException(409, "email_taken")
    user = _new_user(
        email=email,
        name=name,
        password_hash=passwords.hash_password(body.password),
        locale=request_locale(request),
    )
    db.add(user)
    db.commit()
    return _session(user)


class LoginIn(BaseModel):
    email: str
    password: str


@router.post("/login", response_model=AuthResult)
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    email = _clean_email(body.email)
    ratelimit.enforce(f"login_ip:{ratelimit.client_ip(request)}", 20, 300)
    ratelimit.enforce(f"login_email:{email}", 10, 900)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not passwords.verify_password(body.password, user.password_hash):
        raise HTTPException(401, "invalid_credentials")
    return _session(user)


class ForgotIn(BaseModel):
    email: str


def _password_stamp(user: User | None) -> str:
    """Отпечаток текущего пароля: после смены пароля старые ссылки сброса перестают работать."""
    return hashlib.sha256((user.password_hash if user and user.password_hash else "").encode()).hexdigest()[
        :16
    ]


@router.post("/password/forgot")
def password_forgot(body: ForgotIn, request: Request, db: Session = Depends(get_db)) -> dict:
    """Ссылка для установки нового пароля. Отвечаем одинаково, есть такой email или нет."""
    email = _clean_email(body.email)
    ratelimit.enforce(f"reset_ip:{ratelimit.client_ip(request)}", 10, 3600)
    ratelimit.enforce(f"reset_email:{email}", 5, 3600)
    s = get_settings()
    user = db.scalar(select(User).where(User.email == email))
    token = tokens.sign("reset", {"email": email, "ps": _password_stamp(user)}, tokens.RESET_TTL)
    link = f"{s.app_base_url}/auth/reset?token={token}"
    loc = request_locale(request)
    mailer.send_email(email, tr("email.subject", loc), tr("email.body", loc, link=link))
    log.info("password reset link for %s: %s", email, link)
    result: dict = {"sent": True}
    if not s.is_prod and not s.smtp_host:
        result["dev_link"] = link  # для разработки: ссылка прямо в ответе, чтобы не лезть в логи
    return result


class ResetIn(BaseModel):
    token: str
    password: str


@router.post("/password/reset", response_model=AuthResult)
def password_reset(body: ResetIn, request: Request, db: Session = Depends(get_db)):
    """Новый пароль по ссылке из письма. Ссылка доказывает владение email, поэтому аккаунта может ещё не быть."""
    try:
        payload = tokens.verify(body.token, "reset")
    except tokens.TokenError as e:
        raise HTTPException(401, "invalid_or_expired_link") from e
    _check_password(body.password)
    email = payload["email"]
    user = db.scalar(select(User).where(User.email == email))
    if payload.get("ps") != _password_stamp(user):
        raise HTTPException(401, "invalid_or_expired_link")  # ссылкой уже воспользовались
    if user is None:
        user = _new_user(email=email, locale=request_locale(request))
        db.add(user)
    user.password_hash = passwords.hash_password(body.password)
    db.commit()
    return _session(user)


# --- Перенос сессии во внешний браузер (если в WebView Telegram нет микрофона) ----------------


class TokenIn(BaseModel):
    token: str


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
    if user is None or user.deleted_at is not None:
        raise HTTPException(401, "user_not_found")
    # Ссылку «войти как пользователь» из админки выдаём с короткой сессией (sess_ttl)
    return _session(user, min(int(payload.get("sess_ttl", tokens.SESSION_TTL)), tokens.SESSION_TTL))
