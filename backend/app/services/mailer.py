"""Отправка писем (magic link). Без SMTP_HOST — просто пишем письмо в лог (режим разработки)."""

import logging
import smtplib
from email.message import EmailMessage

from app.config import get_settings

log = logging.getLogger(__name__)


def send_email(to: str, subject: str, body: str) -> None:
    s = get_settings()
    if not s.smtp_host:
        log.warning("EMAIL (SMTP не настроен, только лог) to=%s subject=%s\n%s", to, subject, body)
        return
    msg = EmailMessage()
    msg["From"] = s.smtp_from
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    # 465 — SSL сразу (у части хостингов 587 закрыт), остальные порты — STARTTLS
    if s.smtp_port == 465:
        conn = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=15)
    else:
        conn = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15)
    with conn as smtp:
        if s.smtp_port != 465:
            smtp.starttls()
        if s.smtp_user:
            smtp.login(s.smtp_user, s.smtp_password)
        smtp.send_message(msg)
