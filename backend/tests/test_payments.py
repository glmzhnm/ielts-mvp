import pytest

from app.models import Order, User
from app.payments import service
from app.payments.packages import PACKAGES
from app.payments.providers import freedompay_sig


@pytest.fixture()
def admin_h(client, settings, monkeypatch):
    monkeypatch.setattr(settings, "admin_password", "pw")
    return {
        "Authorization": f"Bearer {client.post('/api/admin/login', json={'password': 'pw'}).json()['token']}"
    }


def _order(client, h, code="mock3"):
    r = client.post("/api/orders", headers=h, json={"package_code": code})
    assert r.status_code == 200, r.text
    return r.json()


def test_packages(client):
    p = client.get("/api/payments/packages").json()
    assert {x["code"] for x in p["packages"]} >= {"mock1", "mock3"}


def test_fake_door_saves_intent_and_contact(client, settings, make_user, auth_header, db):
    u = make_user()
    h = auth_header(u)
    o = _order(client, h)
    assert o["mode"] == "fake_door"
    assert (
        client.post(f"/api/orders/{o['order_id']}/contact", headers=h, json={"contact": "@aru"}).status_code
        == 200
    )
    order = db.get(Order, o["order_id"])
    db.refresh(order)
    assert order.contact == "@aru" and order.status == "created"
    db.refresh(u)
    assert u.paid_mocks_left == 0  # без оплаты ничего не начисляем
    assert client.post("/api/orders", headers=h, json={"package_code": "nope"}).status_code == 400


def test_manual_confirm_idempotent(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    o = _order(client, auth_header(u))
    assert o["mode"] == "manual" and f"#{o['order_id']}" in o["instructions"]
    assert client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h).json() == {
        "granted": True
    }
    assert client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h).json() == {
        "granted": False
    }
    db.expire_all()
    assert db.get(User, u.id).paid_mocks_left == 3
    assert client.get("/api/admin/orders", headers=admin_h).json()[0]["status"] == "paid"


def test_cancelled_order_cannot_be_paid(client, make_user, auth_header, admin_h, db):
    o = _order(client, auth_header(make_user()))
    assert client.post(f"/api/admin/orders/{o['order_id']}/cancel", headers=admin_h).status_code == 200
    assert client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h).status_code == 400


def _signed(form, secret="s3cret"):
    return {**form, "pg_sig": freedompay_sig("freedompay", form, secret)}


def test_freedompay_webhook(client, settings, monkeypatch, make_user, auth_header, db):
    monkeypatch.setattr(settings, "freedompay_secret_key", "s3cret")
    u = make_user()
    o = _order(
        client, auth_header(u), "mock1"
    )  # создаётся через fake door — провайдер вебхука проверяется отдельно
    oid = o["order_id"]
    form = {
        "pg_order_id": str(oid),
        "pg_payment_id": "777",
        "pg_result": "1",
        "pg_amount": str(db.get(Order, oid).amount_kzt),
        "pg_salt": "x",
    }

    bad = {**form, "pg_sig": "0" * 32}
    assert client.post("/api/payments/webhook/freedompay", data=bad).status_code == 403

    for _ in range(2):  # провайдеры повторяют вебхуки — второй не должен начислить ещё раз
        r = client.post("/api/payments/webhook/freedompay", data=_signed(form))
        assert r.status_code == 200 and "<pg_status>ok</pg_status>" in r.text
    db.expire_all()
    assert db.get(User, u.id).paid_mocks_left == 1


def test_freedompay_amount_mismatch(client, settings, monkeypatch, make_user, auth_header, db):
    monkeypatch.setattr(settings, "freedompay_secret_key", "s3cret")
    u = make_user()
    oid = _order(client, auth_header(u), "mock1")["order_id"]
    form = {
        "pg_order_id": str(oid),
        "pg_payment_id": "1",
        "pg_result": "1",
        "pg_amount": "10",
        "pg_salt": "x",
    }
    r = client.post("/api/payments/webhook/freedompay", data=_signed(form))
    assert "rejected" in r.text
    db.expire_all()
    assert db.get(User, u.id).paid_mocks_left == 0


def test_unknown_webhook_provider(client):
    assert client.post("/api/payments/webhook/evil", data={}).status_code == 404


def test_grant_unknown_order(db):
    with pytest.raises(service.PaymentError):
        service.grant_paid(db, 999, "x")


def test_intro_price_then_regular(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    h = auth_header(u)
    regular = PACKAGES["mock1"]["amount_kzt"]
    prices = {
        p["code"]: p["amount_kzt"] for p in client.get("/api/payments/packages", headers=h).json()["packages"]
    }
    assert prices["mock1"] == 500 and prices["mock3"] == PACKAGES["mock3"]["amount_kzt"]
    # без входа — обычная цена не ломается, вступительная тоже видна
    assert client.get("/api/payments/packages").status_code == 200
    o = _order(client, h, "mock1")
    assert db.get(Order, o["order_id"]).amount_kzt == 500
    client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h)
    o2 = _order(client, h, "mock1")
    db.expire_all()
    assert db.get(Order, o2["order_id"]).amount_kzt == regular


def test_cancel_paid_order_revokes_mocks(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    o = _order(client, auth_header(u))
    client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h)
    r = client.post(f"/api/admin/orders/{o['order_id']}/cancel", headers=admin_h).json()
    assert r == {"status": "cancelled", "revoked_mocks": 3}
    db.expire_all()
    assert db.get(User, u.id).paid_mocks_left == 0


def test_delete_order(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    o = _order(client, auth_header(u), "mock1")
    client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h)
    r = client.delete(f"/api/admin/orders/{o['order_id']}", headers=admin_h).json()
    assert r == {"deleted": True, "revoked_mocks": 1}
    db.expire_all()
    assert db.get(Order, o["order_id"]) is None and db.get(User, u.id).paid_mocks_left == 0
    assert client.delete(f"/api/admin/orders/{o['order_id']}", headers=admin_h).status_code == 404


def _pay(client, h, admin_h, code):
    o = _order(client, h, code)
    client.post(f"/api/admin/orders/{o['order_id']}/confirm", headers=admin_h)
    return o["order_id"]


def _pkgs(client, h):
    return {p["code"]: p for p in client.get("/api/payments/packages", headers=h).json()["packages"]}


def test_packages_show_anchor_and_discount(client):
    p = client.get("/api/payments/packages").json()
    assert p["valid_days"] == 90
    m5 = {x["code"]: x for x in p["packages"]}["mock5"]
    # акция 5+1: шестой мок в подарок, зачёркнутая цена — 6 × 990
    assert m5["mocks"] == 5 and m5["bonus_mocks"] == 1
    assert m5["regular_amount_kzt"] == 6 * 990 and m5["amount_kzt"] == 3490 and m5["discount_pct"] == 41
    assert {x["code"]: x for x in p["packages"]}["mock3"]["bonus_mocks"] == 0


def test_mock5_grants_bonus_mock(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    h = auth_header(u)
    oid = _pay(client, h, admin_h, "mock5")
    db.expire_all()
    assert db.get(Order, oid).mocks_count == 6
    db.refresh(u)
    assert u.paid_mocks_left == 6


def test_upgrade_credit_after_first_mock(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    from datetime import timedelta

    from app.models import MockSession, utcnow

    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    h = auth_header(u)
    _pay(client, h, admin_h, "mock1")  # вступительный мок за 500
    assert _pkgs(client, h)["mock5"]["promo"] is None  # мок ещё не пройден — зачёта нет

    s = MockSession(user_id=u.id, plan_json={}, status="scored", finished_at=utcnow() - timedelta(hours=47))
    db.add(s)
    db.commit()
    m5 = _pkgs(client, h)["mock5"]
    assert m5["promo"] == "upgrade" and m5["amount_kzt"] == 2990 and m5["promo_until"]
    oid = _pay(client, h, admin_h, "mock5")
    db.expire_all()
    assert db.get(Order, oid).amount_kzt == 2990
    assert _pkgs(client, h)["mock5"]["amount_kzt"] == 3490  # зачёт одноразовый


def test_upgrade_credit_expires_after_48h(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    from datetime import timedelta

    from app.models import MockSession, utcnow

    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    h = auth_header(u)
    _pay(client, h, admin_h, "mock1")
    db.add(
        MockSession(user_id=u.id, plan_json={}, status="scored", finished_at=utcnow() - timedelta(hours=49))
    )
    db.commit()
    assert _pkgs(client, h)["mock5"]["amount_kzt"] == 3490


def test_paid_mocks_expire(client, settings, monkeypatch, make_user, auth_header, admin_h, db):
    from datetime import timedelta

    from app.models import utcnow

    monkeypatch.setattr(settings, "payment_provider", "manual")
    u = make_user()
    h = auth_header(u)
    _pay(client, h, admin_h, "mock3")
    db.expire_all()
    user = db.get(User, u.id)
    left = user.paid_mocks_expire_at.replace(tzinfo=None) - utcnow().replace(tzinfo=None)
    assert timedelta(days=89) < left <= timedelta(days=90)
    assert client.get("/api/me", headers=h).json()["paid_mocks_left"] == 3

    user.paid_mocks_expire_at = utcnow() - timedelta(seconds=1)
    db.commit()
    assert client.get("/api/me", headers=h).json()["paid_mocks_left"] == 0
    # новая покупка не воскрешает сгоревшие моки
    _pay(client, h, admin_h, "mock1")
    db.expire_all()
    assert db.get(User, u.id).paid_mocks_left == 1
