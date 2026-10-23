"""Язык пользователя: выбор, сохранение в аккаунте, письма, уведомления и язык отчёта LLM."""

from urllib.parse import parse_qs, urlparse

from fastapi import Request

from app.i18n import from_accept_language, normalize, request_locale, tr
from app.providers.llm import MockLlm
from app.providers.stt import MockStt
from app.services.telegram_auth import build_init_data
from tests.conftest import BOT_TOKEN
from tests.test_pipeline import _answers


def _req(cookie: str = "", accept: str = "") -> Request:
    headers = []
    if cookie:
        headers.append((b"cookie", cookie.encode()))
    if accept:
        headers.append((b"accept-language", accept.encode()))
    return Request({"type": "http", "headers": headers})


def test_normalize_and_request_locale():
    assert normalize("kk-KZ") == "kk" and normalize("KZ") == "kk" and normalize("en_US") == "en"
    assert normalize("de") is None and normalize(None) is None
    assert from_accept_language("de-DE,en;q=0.8") == "en"
    assert request_locale(_req(cookie="lang=kk", accept="en")) == "kk"  # выбор в интерфейсе главнее
    assert request_locale(_req(accept="en-US"), fallback="kk") == "kk"  # язык Telegram главнее браузера
    assert request_locale(_req(accept="fr")) == "ru"
    assert tr("tg.ready", "en", overall=6.5).startswith("Your report is ready") and "6.5" in tr(
        "tg.ready", "kk", overall=6.5
    )


def test_set_locale(client, make_user, auth_header):
    u = make_user()
    h = auth_header(u)
    assert client.get("/api/me", headers=h).json()["locale"] == "ru"
    assert client.post("/api/me/locale", json={"locale": "kk"}, headers=h).json()["locale"] == "kk"
    assert client.get("/api/me", headers=h).json()["locale"] == "kk"
    assert client.post("/api/me/locale", json={"locale": "de"}, headers=h).status_code == 400


def test_new_users_get_request_locale(client, settings, monkeypatch):
    sent = []
    monkeypatch.setattr("app.services.mailer.send_email", lambda to, subj, body: sent.append((subj, body)))
    client.cookies.set("lang", "en")
    link = client.post("/api/auth/password/forgot", json={"email": "en@x.co"}).json()["dev_link"]
    assert sent[0][0] == "Your Speakmo password" and "valid for 30 minutes" in sent[0][1]
    token = parse_qs(urlparse(link).query)["token"][0]
    r = client.post("/api/auth/password/reset", json={"token": token, "password": "secret123"})
    assert r.json()["user"]["locale"] == "en"
    r = client.post("/api/auth/register", json={"email": "en2@x.co", "password": "secret123", "name": "E"})
    assert r.json()["user"]["locale"] == "en"
    client.cookies.clear()
    # Telegram без cookie: язык из language_code
    init = build_init_data({"id": 42, "first_name": "A", "language_code": "kk"}, BOT_TOKEN)
    assert client.post("/api/auth/telegram", json={"init_data": init}).json()["user"]["locale"] == "kk"


class _RecordingLlm(MockLlm):
    def __init__(self):
        super().__init__()
        self.prompts: list[str] = []

    def complete(self, *, system, user, **kw):
        self.prompts.append(user)
        return super().complete(system=system, user=user, **kw)


def test_report_language_in_prompts():
    from app.scoring.pipeline import score_answers

    llm = _RecordingLlm()
    score_answers(_answers(), stt=MockStt(), llm=llm, language="kk")
    assert len(llm.prompts) == 3 and all("in Kazakh" in p for p in llm.prompts)
    assert not any("Russian" in p or "$language" in p for p in llm.prompts)
