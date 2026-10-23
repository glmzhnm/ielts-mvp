from urllib.parse import parse_qs, urlparse

from app.services.telegram_auth import build_init_data
from tests.conftest import BOT_TOKEN

TG_USER = {"id": 777, "first_name": "Aru", "username": "aru"}


def test_telegram_login_creates_user_once(client, settings):
    init = build_init_data(TG_USER, BOT_TOKEN)
    r1 = client.post("/api/auth/telegram", json={"init_data": init})
    assert r1.status_code == 200, r1.text
    u = r1.json()["user"]
    assert u["telegram_id"] == 777 and u["free_mocks_left"] == 0 and u["name"] == "Aru"
    r2 = client.post("/api/auth/telegram", json={"init_data": init})
    assert r2.json()["user"]["id"] == u["id"]  # тот же аккаунт, а не новый


def test_telegram_bad_signature(client, settings):
    init = build_init_data(TG_USER, "999:OTHER")
    assert client.post("/api/auth/telegram", json={"init_data": init}).status_code == 401


def test_telegram_expired(client, settings):
    init = build_init_data(TG_USER, BOT_TOKEN, auth_date=1_000_000)
    assert client.post("/api/auth/telegram", json={"init_data": init}).status_code == 401


def _reset_token(client, email: str) -> str:
    r = client.post("/api/auth/password/forgot", json={"email": email})
    assert r.status_code == 200, r.text
    return parse_qs(urlparse(r.json()["dev_link"]).query)["token"][0]


def test_register_and_login(client, settings):
    r = client.post(
        "/api/auth/register",
        json={"email": " Test@Example.com ", "password": "secret123", "name": " Aru  B "},
    )
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    assert u["email"] == "test@example.com" and u["name"] == "Aru B"
    me = client.get("/api/me", headers={"Authorization": f"Bearer {r.json()['token']}"})
    assert me.json()["email"] == "test@example.com"

    ok = client.post("/api/auth/login", json={"email": "TEST@example.com", "password": "secret123"})
    assert ok.status_code == 200 and ok.json()["user"]["id"] == u["id"]
    bad = client.post("/api/auth/login", json={"email": "test@example.com", "password": "wrong-pass"})
    assert bad.status_code == 401 and bad.json()["detail"] == "invalid_credentials"
    nobody = client.post("/api/auth/login", json={"email": "no@example.com", "password": "secret123"})
    assert nobody.status_code == 401


def test_register_validation(client, settings):
    def reg(**kw):
        return client.post(
            "/api/auth/register", json={"email": "a@b.co", "password": "secret123", "name": "A", **kw}
        )

    assert reg(email="nope").status_code == 400
    assert reg(password="short").json()["detail"] == "weak_password"
    assert reg(name="   ").json()["detail"] == "name_required"
    assert reg().status_code == 200
    assert reg().json()["detail"] == "email_taken"  # повторная регистрация того же email


def test_legacy_user_without_password_sets_it_via_reset(client, settings, make_user):
    make_user(email="old@x.co")  # аккаунт из времён magic link / Google — без пароля
    assert (
        client.post("/api/auth/login", json={"email": "old@x.co", "password": "anything1"}).status_code == 401
    )
    assert (
        client.post(
            "/api/auth/register", json={"email": "old@x.co", "password": "x" * 8, "name": "O"}
        ).status_code
        == 409
    )
    token = _reset_token(client, "old@x.co")
    assert (
        client.post("/api/auth/password/reset", json={"token": token, "password": "short"}).status_code == 400
    )
    r = client.post("/api/auth/password/reset", json={"token": token, "password": "newpass123"})
    assert r.status_code == 200 and r.json()["user"]["email"] == "old@x.co"
    assert (
        client.post("/api/auth/login", json={"email": "old@x.co", "password": "newpass123"}).status_code
        == 200
    )
    # ссылка одноразовая: после смены пароля она больше не работает
    assert (
        client.post("/api/auth/password/reset", json={"token": token, "password": "again12345"}).status_code
        == 401
    )


def test_reset_token_is_not_a_session(client, settings):
    token = _reset_token(client, "a@b.co")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    assert (
        client.post(
            "/api/auth/password/reset", json={"token": token + "x", "password": "newpass123"}
        ).status_code
        == 401
    )


def test_forgot_rate_limited(client, settings):
    codes = [client.post("/api/auth/password/forgot", json={"email": "x@y.co"}).status_code for _ in range(7)]
    assert codes[:5] == [200] * 5 and 429 in codes


def test_login_rate_limited(client, settings):
    codes = [
        client.post("/api/auth/login", json={"email": "x@y.co", "password": "wrong-pass"}).status_code
        for _ in range(12)
    ]
    assert codes[:10] == [401] * 10 and 429 in codes


def test_password_hash_roundtrip():
    from app.services.passwords import hash_password, verify_password

    h = hash_password("пароль-123")
    assert h.startswith("scrypt$") and verify_password("пароль-123", h)
    assert (
        not verify_password("пароль-124", h)
        and not verify_password("x", None)
        and not verify_password("x", "junk")
    )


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
