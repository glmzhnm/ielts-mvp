from app.models import HumanRating, MockSession, RealExamResult, Score, UsageEvent


def _admin(client, settings, monkeypatch):
    monkeypatch.setattr(settings, "admin_password", "secret")
    assert client.post("/api/admin/login", json={"password": "nope"}).status_code == 401
    tok = client.post("/api/admin/login", json={"password": "secret"}).json()["token"]
    return {"Authorization": f"Bearer {tok}"}


def _scored(db, user, bands=(6.0, 6.5, 6.0, 6.5), overall=6.5):
    s = MockSession(user_id=user.id, plan_json={}, status="scored")
    db.add(s)
    db.commit()
    db.add(Score(session_id=s.id, fluency=bands[0], lexical=bands[1], grammar=bands[2], pronunciation=bands[3],
                 overall=overall, model_version="t", report_json={}, llm_raw_json={}))  # fmt: skip
    db.add(UsageEvent(session_id=s.id, provider="anthropic", operation="llm_score", cost_usd=0.05))
    db.commit()
    return s


def test_admin_requires_login(client, settings, monkeypatch):
    assert client.get("/api/admin/mocks").status_code == 401
    monkeypatch.setattr(settings, "admin_password", "")
    assert (
        client.post("/api/admin/login", json={"password": ""}).status_code == 401
    )  # пустой пароль = выключено


def test_user_token_is_not_admin(client, settings, make_user, auth_header):
    assert client.get("/api/admin/mocks", headers=auth_header(make_user())).status_code == 401


def test_list_rate_metrics_costs(client, settings, monkeypatch, db, make_user):
    h = _admin(client, settings, monkeypatch)
    u = make_user(email="a@b.co")
    s1 = _scored(db, u)
    s2 = _scored(db, u, (7.0, 7.0, 6.5, 7.0), 7.0)
    lst = client.get("/api/admin/mocks", headers=h).json()
    assert lst["total"] == 2 and lst["items"][0]["cost_usd"] == 0.05 and lst["items"][0]["user"] == "a@b.co"

    r = client.post(f"/api/admin/mocks/{s1.id}/ratings", headers=h,
                    json={"rater_name": "T", "fluency": 6, "lexical": 6, "grammar": 6, "pronunciation": 7})  # fmt: skip
    assert r.json()["overall"] == 6.5  # 6.25 -> 6.5
    assert client.post(f"/api/admin/mocks/{s1.id}/ratings", headers=h,
                       json={"rater_name": "T", "fluency": 6.3, "lexical": 6, "grammar": 6, "pronunciation": 7}
                       ).status_code == 422  # fmt: skip
    client.post(f"/api/admin/mocks/{s2.id}/ratings", headers=h,
                json={"rater_name": "T", "fluency": 7, "lexical": 7, "grammar": 7, "pronunciation": 7})  # fmt: skip
    m = client.get("/api/admin/metrics", headers=h).json()
    assert m["human"]["overall"]["n"] == 2 and m["human"]["fluency"]["mae"] == 0.0
    assert m["human"]["grammar"]["mae"] == 0.25 and m["sessions_rated"] == 2

    detail = client.get(f"/api/admin/mocks/{s1.id}", headers=h).json()
    assert detail["ratings"][0]["rater_name"] == "T" and detail["score"]["overall"] == 6.5

    c = client.get("/api/admin/costs", headers=h).json()
    assert c["total_usd"] == 0.1 and c["mocks_scored"] == 2 and c["avg_per_mock_usd"] == 0.05
    assert db.query(HumanRating).count() == 2


def test_real_exam_form(client, make_user, auth_header, db):
    u = make_user()
    h = auth_header(u)
    assert (
        client.post(
            "/api/me/real-exams", headers=h, json={"exam_date": "2099-01-01", "overall": 7}
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/me/real-exams", headers=h, json={"exam_date": "2026-09-01", "overall": 7.2}
        ).status_code
        == 422
    )
    r = client.post(
        "/api/me/real-exams", headers=h, json={"exam_date": "2026-09-01", "overall": 7, "fluency": 7.5}
    )
    assert r.status_code == 200 and r.json()["fluency"] == 7.5
    assert len(client.get("/api/me/real-exams", headers=h).json()) == 1
    assert db.query(RealExamResult).count() == 1


def test_bot_internal(client, settings, monkeypatch, db, make_user):
    monkeypatch.setattr(settings, "bot_internal_token", "bt")
    u = make_user(telegram_id=555)
    assert client.get("/api/internal/bot/last-result?telegram_id=555").status_code == 401
    h = {"X-Bot-Token": "bt"}
    assert client.get("/api/internal/bot/last-result?telegram_id=555", headers=h).json()["found"] is False
    _scored(db, u)
    r = client.get("/api/internal/bot/last-result?telegram_id=555", headers=h).json()
    assert r["found"] and r["overall"] == 6.5 and "t.me/share" in r["share_url"]


def test_users_and_impersonate(client, settings, monkeypatch, make_user, auth_header):
    import time
    from urllib.parse import parse_qs, urlparse

    from app.services import tokens

    u = make_user(email="pupil@x.co")
    make_user(email="other@x.co")
    assert client.post(f"/api/admin/users/{u.id}/impersonate").status_code == 401
    assert client.post(f"/api/admin/users/{u.id}/impersonate", headers=auth_header(u)).status_code == 401
    h = _admin(client, settings, monkeypatch)
    found = client.get("/api/admin/users", params={"q": "pupil"}, headers=h).json()
    assert [r["label"] for r in found] == ["pupil@x.co"]
    assert client.post("/api/admin/users/99999/impersonate", headers=h).status_code == 404
    url = client.post(f"/api/admin/users/{u.id}/impersonate", headers=h).json()["url"]
    token = parse_qs(urlparse(url).query)["token"][0]
    r = client.post("/api/auth/handoff/redeem", json={"token": token}).json()
    assert r["user"]["email"] == "pupil@x.co"
    sess = tokens.verify(r["token"], "session")
    assert sess["uid"] == u.id and sess["exp"] - time.time() <= tokens.IMPERSONATE_TTL
    assert (
        client.get("/api/me", headers={"Authorization": f"Bearer {r['token']}"}).json()["email"]
        == "pupil@x.co"
    )


def test_change_balance(client, settings, monkeypatch, make_user, db):
    from datetime import UTC, datetime, timedelta

    u = make_user(email="bal@x.co")
    url = f"/api/admin/users/{u.id}/balance"
    assert client.post(url, json={"kind": "free", "delta": 1}).status_code == 401
    h = _admin(client, settings, monkeypatch)
    assert (
        client.post(
            "/api/admin/users/99999/balance", json={"kind": "free", "delta": 1}, headers=h
        ).status_code
        == 404
    )
    assert client.post(url, json={"kind": "bogus", "delta": 1}, headers=h).status_code == 422

    start_free = u.free_mocks_left
    r = client.post(url, json={"kind": "free", "delta": 2}, headers=h).json()
    assert r["free_mocks_left"] == start_free + 2
    r = client.post(url, json={"kind": "free", "delta": -50}, headers=h).json()
    assert r["free_mocks_left"] == 0  # не уходит в минус

    # Сгоревший платный остаток не воскрешается, начисление открывает новый срок
    u.paid_mocks_left = 3
    u.paid_mocks_expire_at = datetime.now(UTC) - timedelta(days=1)
    db.commit()
    r = client.post(url, json={"kind": "paid", "delta": 1}, headers=h).json()
    assert r["paid_mocks_left"] == 1
    db.refresh(u)
    assert u.paid_mocks_expire_at.replace(tzinfo=UTC) > datetime.now(UTC) + timedelta(days=89)
    r = client.post(url, json={"kind": "paid", "delta": -1}, headers=h).json()
    assert r["paid_mocks_left"] == 0
    listed = client.get("/api/admin/users", params={"q": "bal@"}, headers=h).json()[0]
    assert (listed["free_mocks_left"], listed["paid_mocks_left"]) == (0, 0)
