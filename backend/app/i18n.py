"""Язык пользователя (ru/kk/en) и тексты, которые бэкенд отправляет сам: письма, уведомления в Telegram.
Язык интерфейса выбирается на фронте и хранится в cookie `lang`; у пользователя он копируется в users.locale."""

from fastapi import Request

LOCALES = ("ru", "kk", "en")
DEFAULT = "ru"
LOCALE_COOKIE = "lang"
# Название языка для промптов LLM (на нём пишется отчёт)
LLM_LANGUAGE = {"ru": "Russian", "kk": "Kazakh", "en": "English"}


def normalize(code: str | None) -> str | None:
    """'kk', 'kk-KZ', 'en_US' → поддерживаемый язык; неизвестный → None."""
    c = (code or "").strip().lower()[:2]
    if c == "kz":
        c = "kk"
    return c if c in LOCALES else None


def from_accept_language(header: str | None) -> str | None:
    for part in (header or "").split(","):
        loc = normalize(part.split(";")[0])
        if loc:
            return loc
    return None


def request_locale(request: Request, fallback: str | None = None) -> str:
    """Язык запроса: выбранный в интерфейсе (cookie), иначе fallback (например, язык Telegram), иначе Accept-Language."""
    return (
        normalize(request.cookies.get(LOCALE_COOKIE))
        or normalize(fallback)
        or from_accept_language(request.headers.get("accept-language"))
        or DEFAULT
    )


MESSAGES: dict[str, dict[str, str]] = {
    "email.subject": {
        "ru": "Пароль для Speakmo",
        "kk": "Speakmo құпиясөзі",
        "en": "Your Speakmo password",
    },
    "email.body": {
        "ru": "Чтобы задать новый пароль, открой ссылку (действует 30 минут):\n\n{link}\n\n"
        "Если ты не запрашивал смену пароля — просто проигнорируй письмо.",
        "kk": "Жаңа құпиясөз орнату үшін сілтемені аш (30 минут жарамды):\n\n{link}\n\n"
        "Егер құпиясөзді өзгертуді сен сұрамаған болсаң — хатты елеме.",
        "en": "To set a new password, open this link (valid for 30 minutes):\n\n{link}\n\n"
        "If you didn't request it, just ignore this email.",
    },
    "tg.ready": {
        "ru": "Отчёт готов! Общий балл: {overall}\nОткрой отчёт, чтобы увидеть разбор и рекомендации.",
        "kk": "Есеп дайын! Жалпы балл: {overall}\nТалдау мен ұсыныстарды көру үшін есепті аш.",
        "en": "Your report is ready! Overall band: {overall}\nOpen the report to see the breakdown and tips.",
    },
    "tg.openReport": {"ru": "Открыть отчёт", "kk": "Есепті ашу", "en": "Open report"},
    "tg.share": {"ru": "Поделиться результатом", "kk": "Нәтижемен бөлісу", "en": "Share result"},
    "share.text": {
        "ru": "Мой результат на пробном IELTS Speaking: {overall}. Попробуй тоже!",
        "kk": "IELTS Speaking сынағындағы нәтижем: {overall}. Сен де байқап көр!",
        "en": "My IELTS Speaking mock result: {overall}. Give it a try!",
    },
}


def tr(key: str, locale: str | None, **params) -> str:
    texts = MESSAGES[key]
    return texts.get(locale or DEFAULT, texts[DEFAULT]).format(**params)
