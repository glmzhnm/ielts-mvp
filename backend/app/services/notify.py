"""Уведомления в Telegram через Bot API (без процесса бота: воркер шлёт сообщение напрямую)."""

import logging
from urllib.parse import quote

import httpx

from app.config import get_settings
from app.i18n import tr

log = logging.getLogger(__name__)


def share_url(overall: float, locale: str | None = None) -> str:
    s = get_settings()
    bot = f"https://t.me/{s.telegram_bot_username}" if s.telegram_bot_username else s.app_base_url
    text = tr("share.text", locale, overall=overall)
    return f"https://t.me/share/url?url={quote(bot)}&text={quote(text)}"


def send_message(telegram_id: int, text: str, keyboard: dict | None = None) -> bool:
    s = get_settings()
    if not s.telegram_bot_token:
        log.info("telegram token not set, skip message to %s", telegram_id)
        return False
    payload: dict = {"chat_id": telegram_id, "text": text}
    if keyboard:
        payload["reply_markup"] = keyboard
    try:
        r = httpx.post(
            f"https://api.telegram.org/bot{s.telegram_bot_token}/sendMessage", json=payload, timeout=10
        )
        r.raise_for_status()
        return True
    except httpx.HTTPError:
        log.exception("telegram message to %s failed", telegram_id)
        return False


def send_report_ready(telegram_id: int, session_id: str, overall: float, locale: str | None = None) -> bool:
    s = get_settings()
    if not s.telegram_bot_token:
        log.info("telegram token not set, skip notify for %s", session_id)
        return False
    report_url = f"{s.telegram_webapp_url.rstrip('/')}/report/{session_id}"
    keyboard = {
        "inline_keyboard": [
            # web_app-кнопка открывает отчёт прямо в Mini App (нужен HTTPS-адрес)
            [{"text": tr("tg.openReport", locale), "web_app": {"url": report_url}}]
            if report_url.startswith("https://")
            else [{"text": tr("tg.openReport", locale), "url": report_url}],
            [{"text": tr("tg.share", locale), "url": share_url(overall, locale)}],
        ]
    }
    try:
        r = httpx.post(
            f"https://api.telegram.org/bot{s.telegram_bot_token}/sendMessage",
            json={
                "chat_id": telegram_id,
                "text": tr("tg.ready", locale, overall=overall),
                "reply_markup": keyboard,
            },
            timeout=10,
        )
        r.raise_for_status()
        return True
    except httpx.HTTPError:
        log.exception("telegram notify failed for %s", session_id)
        return False
