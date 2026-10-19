from urllib.parse import parse_qs, urlparse

from app.services.telegram_auth import build_init_data
from tests.conftest import BOT_TOKEN

TG_USER = {"id": 777, "first_name": "Aru", "username": "aru"}


def test_telegram_login_creates_user_once(client, settings):
    init = build_init_data(TG_USER, BOT_TOKEN)
    r1 = client.post("/api/auth/telegram", json={"init_data": init})
    assert r1.status_code == 200, r1.text
    u = r1.json()["user"]
    assert u["telegram_id"] == 777 and u["free_mocks_left"] == 1 and u["name"] == "Aru"
    r2 = client.post("/api/auth/telegram", json={"init_data": init})
    assert r2.json()["user"]["id"] == u["id"]  # тот же аккаунт => второго бесплатного мока нет


def test_telegram_bad_signature(client, settings):
    init = build_init_data(TG_USER, "999:OTHER")
    assert client.post("/api/auth/telegram", json={"init_data": init}).status_code == 401


def test_telegram_expired(client, settings):
    init = build_init_data(TG_USER, BOT_TOKEN, auth_date=1_000_000)
    assert client.post("/api/auth/telegram", json={"init_data": init}).status_code == 401


def test_magic_link_flow(client, settings):
    r = client.post("/api/auth/email/request", json={"email": " Test@Example.com "})
    assert r.status_code == 200
    link = r.json()["dev_link"]
    token = parse_qs(urlparse(link).query)["token"][0]
    v = client.post("/api/auth/email/verify", json={"token": token})
    assert v.status_code == 200
    assert v.json()["user"]["email"] == "test@example.com"
    me = client.get("/api/me", headers={"Authorization": f"Bearer {v.json()['token']}"})
    assert me.json()["email"] == "test@example.com"


def test_magic_token_cannot_be_used_as_session(client, settings):
    link = client.post("/api/auth/email/request", json={"email": "a@b.co"}).json()["dev_link"]
    token = parse_qs(urlparse(link).query)["token"][0]
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_magic_rate_limited(client, settings):
    codes = [client.post("/api/auth/email/request", json={"email": "x@y.co"}).status_code for _ in range(7)]
    assert codes[:5] == [200] * 5 and 429 in codes


def test_invalid_email(client, settings):
    assert client.post("/api/auth/email/request", json={"email": "nope"}).status_code == 400


def test_google_login(client, settings, monkeypatch):
    from app.api import auth

    monkeypatch.setattr(settings, "google_client_id", "cid")
    monkeypatch.setattr(
        auth,
        "verify_google_id_token",
        lambda c: {"aud": "cid", "email": "G@x.com", "email_verified": "true", "name": "G"},
    )
    r = client.post("/api/auth/google", json={"credential": "x"})
    assert r.status_code == 200 and r.json()["user"]["email"] == "g@x.com"
    monkeypatch.setattr(auth, "verify_google_id_token", lambda c: {"aud": "other", "email": "g@x.com"})
    assert client.post("/api/auth/google", json={"credential": "x"}).status_code == 401


def test_consent_and_handoff(client, settings, make_user, auth_header):
    u = make_user(consent_recordings=False)
    h = auth_header(u)
    assert client.post("/api/me/consent", json={"agree": False}, headers=h).status_code == 400
    r = client.post("/api/me/consent", json={"agree": True}, headers=h)
    assert r.json()["consent_recordings"] is True and r.json()["consent_at"]

    url = client.post("/api/auth/handoff", json={"next": "/mock"}, headers=h).json()["url"]
    token = parse_qs(urlparse(url).query)["token"][0]
    r = client.post("/api/auth/handoff/redeem", json={"token": token})
    assert r.status_code == 200 and r.json()["user"]["id"] == u.id
