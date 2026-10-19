"""Уведомления в Telegram через Bot API (без процесса бота: воркер шлёт сообщение напрямую)."""

import logging
from urllib.parse import quote

import httpx

from app.config import get_settings

log = logging.getLogger(__name__)


def share_url(overall: float) -> str:
    s = get_settings()
    bot = f"https://t.me/{s.telegram_bot_username}" if s.telegram_bot_username else s.app_base_url
    text = f"Мой результат на пробном IELTS Speaking: {overall}. Попробуй тоже!"
    return f"https://t.me/share/url?url={quote(bot)}&text={quote(text)}"


def send_report_ready(telegram_id: int, session_id: str, overall: float) -> bool:
    s = get_settings()
    if not s.telegram_bot_token:
        log.info("telegram token not set, skip notify for %s", session_id)
        return False
    report_url = f"{s.telegram_webapp_url.rstrip('/')}/report/{session_id}"
    keyboard = {
        "inline_keyboard": [
            # web_app-кнопка открывает отчёт прямо в Mini App (нужен HTTPS-адрес)
            [{"text": "Открыть отчёт", "web_app": {"url": report_url}}]
            if report_url.startswith("https://")
            else [{"text": "Открыть отчёт", "url": report_url}],
            [{"text": "Поделиться результатом", "url": share_url(overall)}],
        ]
    }
    try:
        r = httpx.post(
            f"https://api.telegram.org/bot{s.telegram_bot_token}/sendMessage",
            json={
                "chat_id": telegram_id,
                "text": f"Отчёт готов! Общий балл: {overall}\nОткрой отчёт, чтобы увидеть разбор и рекомендации.",
                "reply_markup": keyboard,
            },
            timeout=10,
        )
        r.raise_for_status()
        return True
    except httpx.HTTPError:
        log.exception("telegram notify failed for %s", session_id)
        return False
