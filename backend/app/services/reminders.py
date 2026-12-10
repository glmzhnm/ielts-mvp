"""Напоминания о неиспользованных платных моках.

Кому: у пользователя есть действующий платный баланс, а мок он не начинал REMIND_AFTER с момента последней
активности (покупка, мок, регистрация). Серия на один период бездействия:
  1) через REMIND_AFTER бездействия;
  2) через REPEAT_AFTER после первого;
  3) за EXPIRY_WARN до сгорания баланса (если срок есть).
Новый мок или покупка начинают серию заново. Канал — Telegram, если аккаунт из бота, иначе email.
Отписка — ссылкой в сообщении (users.reminders_opt_out). Шлём только днём по Алматы.

Включается MOCK_REMINDERS_ENABLED=true; фоновый поток в backend проверяет раз в час.
Вручную: `python -m app.services.reminders` — показать, кому сейчас ушло бы (ничего не отправляет);
`--send` — отправить.
"""

import logging
import sys
import threading
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import session_factory
from app.i18n import tr
from app.models import MockSession, Order, User
from app.payments.service import paid_not_expired
from app.services import mailer, notify, tokens

log = logging.getLogger(__name__)

REMIND_AFTER = timedelta(days=2)
REPEAT_AFTER = timedelta(days=5)
EXPIRY_WARN = timedelta(days=7)
MAX_REMINDERS = 3
SEND_HOURS = (10, 20)  # [с, до) по Алматы
TZ = ZoneInfo("Asia/Almaty")
MAX_PER_RUN = 50  # предохранитель: за один проход не больше
CHECK_EVERY_SEC = 3600
LOCK_KEY = "reminders:run"
UNSUB_TTL = 60 * 60 * 24 * 365


@dataclass
class Due:
    user: User
    kind: str  # remind | expiring
    channel: str  # telegram | email
    sent_before: int  # сколько напоминаний уже было в текущем периоде бездействия


def _aware(dt: datetime | None) -> datetime | None:
    # SQLite в тестах возвращает naive-время; в Postgres оно уже с поясом
    return dt.replace(tzinfo=UTC) if dt is not None and dt.tzinfo is None else dt


def _channel(user: User) -> str | None:
    if user.telegram_id and get_settings().telegram_bot_token:
        return "telegram"
    if user.email:
        return "email"
    return None


def _sent(user: User, inactive_since: datetime) -> int:
    last = _aware(user.last_mock_reminder_at)
    return user.mock_reminders_sent if last and last >= inactive_since else 0


def _kind(user: User, sent: int, inactive_since: datetime, now: datetime) -> str | None:
    last = _aware(user.last_mock_reminder_at)
    expire = _aware(user.paid_mocks_expire_at)
    expiring_soon = expire is not None and expire - now <= EXPIRY_WARN
    if sent >= MAX_REMINDERS:
        return None
    if sent == 0:
        if now - inactive_since < REMIND_AFTER:
            return None
        return "expiring" if expiring_soon else "remind"
    if expiring_soon:
        # Предупреждение о сгорании — одно, даже если обычное напоминание уже было в эти 7 дней
        return "expiring" if last < expire - EXPIRY_WARN else None
    if sent == 1 and now - last >= REPEAT_AFTER:
        return "remind"
    return None


def find_due(db: Session, now: datetime | None = None) -> list[Due]:
    now = now or datetime.now(UTC)
    last_paid = (
        select(Order.user_id, func.max(Order.paid_at).label("at"))
        .where(Order.status == "paid")
        .group_by(Order.user_id)
        .subquery()
    )
    last_mock = (
        select(MockSession.user_id, func.max(MockSession.started_at).label("at"))
        .group_by(MockSession.user_id)
        .subquery()
    )
    rows = db.execute(
        select(User, last_paid.c.at, last_mock.c.at)
        .outerjoin(last_paid, last_paid.c.user_id == User.id)
        .outerjoin(last_mock, last_mock.c.user_id == User.id)
        .where(
            User.deleted_at.is_(None),
            User.reminders_opt_out.is_(False),
            User.paid_mocks_left > 0,
            paid_not_expired(now),
        )
        .order_by(User.id)
    ).all()
    out = []
    for user, paid_at, mock_at in rows:
        inactive_since = max(d for d in (_aware(user.created_at), _aware(paid_at), _aware(mock_at)) if d)
        sent = _sent(user, inactive_since)
        kind = _kind(user, sent, inactive_since, now)
        channel = _channel(user)
        if kind and channel:
            out.append(Due(user, kind, channel, sent))
    return out


def unsubscribe_link(user: User) -> str:
    token = tokens.sign("unsub", {"uid": user.id}, UNSUB_TTL)
    return f"{get_settings().app_base_url}/api/reminders/unsubscribe?token={token}"


def _send(d: Due) -> bool:
    s, u = get_settings(), d.user
    loc = u.locale
    params = {"left": u.paid_mocks_left}
    if d.kind == "expiring":
        params["date"] = _aware(u.paid_mocks_expire_at).astimezone(TZ).strftime("%d.%m.%Y")
    unsub = unsubscribe_link(u)
    if d.channel == "telegram":
        url = f"{s.telegram_webapp_url.rstrip('/')}/dashboard"
        start = {"text": tr("remind.start", loc)}
        start |= {"web_app": {"url": url}} if url.startswith("https://") else {"url": url}
        keyboard = {"inline_keyboard": [[start], [{"text": tr("remind.stop", loc), "url": unsub}]]}
        text = tr(f"remind.{'body' if d.kind == 'remind' else 'expiring'}", loc, link=url, **params)
        return notify.send_message(u.telegram_id, text, keyboard)
    url = f"{s.app_base_url}/dashboard"
    body = tr(f"remind.{'body' if d.kind == 'remind' else 'expiring'}", loc, link=url, **params)
    body += "\n\n" + tr("remind.unsubscribe", loc, link=unsub)
    try:
        mailer.send_email(u.email, tr("remind.subject", loc), body)
        return True
    except Exception:
        log.exception("reminder email to user %s failed", u.id)
        return False


def in_send_hours(now: datetime) -> bool:
    return SEND_HOURS[0] <= now.astimezone(TZ).hour < SEND_HOURS[1]


def send_due(db: Session, now: datetime | None = None) -> dict:
    now = now or datetime.now(UTC)
    out = {"sent": 0, "failed": 0}
    for d in find_due(db, now)[:MAX_PER_RUN]:
        if not _send(d):
            out["failed"] += 1
            continue
        d.user.mock_reminders_sent = d.sent_before + 1
        d.user.last_mock_reminder_at = now
        db.commit()  # по одному: сбой на середине не приведёт к повторной отправке уже отправленным
        out["sent"] += 1
        log.info("reminder %s via %s to user %s", d.kind, d.channel, d.user.id)
    return out


def _acquire_lock() -> bool:
    """Один проход на все процессы uvicorn. Без Redis пропускаем: лучше не отправить, чем отправить дважды."""
    try:
        import redis

        r = redis.Redis.from_url(get_settings().redis_url, socket_timeout=2)
        return bool(r.set(LOCK_KEY, "1", nx=True, ex=CHECK_EVERY_SEC - 60))
    except Exception as e:  # noqa: BLE001
        log.warning("reminders: redis unavailable (%s)", e.__class__.__name__)
        return False


def _loop() -> None:
    time.sleep(180)
    while True:
        try:
            if in_send_hours(datetime.now(UTC)) and _acquire_lock():
                with session_factory() as db:
                    send_due(db)
        except Exception:
            log.exception("reminders failed")
        time.sleep(CHECK_EVERY_SEC)


def start_hourly() -> None:
    if get_settings().mock_reminders_enabled:
        threading.Thread(target=_loop, name="mock-reminders", daemon=True).start()


if __name__ == "__main__":
    logging.basicConfig(level="INFO")
    with session_factory() as db:
        if "--send" in sys.argv:
            print(send_due(db))
        else:
            for d in find_due(db):
                print(d.user.id, d.kind, d.channel, "left", d.user.paid_mocks_left)
