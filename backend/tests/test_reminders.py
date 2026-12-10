"""Напоминания о неиспользованных платных моках: кому, когда, каким каналом, отписка."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models import MockSession, Order, User
from app.services import mailer, notify, reminders

NOW = datetime(2026, 12, 10, 8, tzinfo=UTC)  # 13:00 по Алматы
DAY = timedelta(days=1)


@pytest.fixture()
def sent(monkeypatch, settings):
    out = []
    monkeypatch.setattr(
        mailer, "send_email", lambda to, subject, body: out.append(("email", to, subject, body))
    )
    monkeypatch.setattr(
        notify, "send_message", lambda tid, text, kb=None: out.append(("tg", tid, text, kb)) or True
    )
    return out


def _buyer(db, make_user, paid_days_ago, **kw):
    paid_at = NOW - paid_days_ago * DAY
    kw.setdefault("email", "buyer@example.com")
    u = make_user(
        paid_mocks_left=1,
        free_mocks_left=0,
        paid_mocks_expire_at=paid_at + 90 * DAY,
        created_at=paid_at - DAY,
        **kw,
    )
    db.add(
        Order(
            user_id=u.id,
            package_code="mock1",
            mocks_count=1,
            amount=299,
            status="paid",
            provider="x",
            paid_at=paid_at,
        )
    )
    db.commit()
    return u


def test_series_of_reminders(db, make_user, sent):
    u = _buyer(db, make_user, paid_days_ago=1)
    assert reminders.find_due(db, NOW) == []  # ещё рано

    t = NOW + DAY
    assert reminders.send_due(db, t) == {"sent": 1, "failed": 0}
    kind, to, subject, body = sent[-1]
    assert (kind, to) == ("email", "buyer@example.com")
    assert "http://test/dashboard" in body and "/api/reminders/unsubscribe?token=" in body
    assert reminders.send_due(db, t + DAY) == {"sent": 0, "failed": 0}

    # Второе — через 5 дней после первого, третьего обычного нет
    assert reminders.send_due(db, t + 5 * DAY) == {"sent": 1, "failed": 0}
    assert reminders.send_due(db, t + 20 * DAY) == {"sent": 0, "failed": 0}

    # За неделю до сгорания — предупреждение с датой, и больше ничего
    expire = u.paid_mocks_expire_at.replace(tzinfo=UTC)
    assert reminders.send_due(db, expire - 6 * DAY) == {"sent": 1, "failed": 0}
    assert "сгорят" in sent[-1][3]
    assert reminders.send_due(db, expire - DAY) == {"sent": 0, "failed": 0}
    db.refresh(u)
    assert u.mock_reminders_sent == 3
    assert len(sent) == 3


def test_new_mock_restarts_series(db, make_user, sent):
    u = _buyer(db, make_user, paid_days_ago=10)
    assert reminders.send_due(db, NOW)["sent"] == 1
    db.add(MockSession(user_id=u.id, status="scored", started_at=NOW + DAY, is_free=False))
    db.commit()
    assert reminders.find_due(db, NOW + 2 * DAY) == []  # только что был мок
    due = reminders.find_due(db, NOW + 3 * DAY)
    assert [(d.kind, d.sent_before) for d in due] == [("remind", 0)]


def test_expiring_first_if_little_time_left(db, make_user, sent):
    _buyer(db, make_user, paid_days_ago=85)
    assert [d.kind for d in reminders.find_due(db, NOW)] == ["expiring"]


@pytest.mark.parametrize(
    "kw",
    [
        {"reminders_opt_out": True},
        {"deleted_at": NOW},
        {"email": None},  # нет канала связи
    ],
)
def test_not_reminded(db, make_user, sent, kw):
    _buyer(db, make_user, paid_days_ago=10, **kw)
    assert reminders.find_due(db, NOW) == []


def test_no_balance_or_expired(db, make_user, sent):
    u = _buyer(db, make_user, paid_days_ago=10)
    u.paid_mocks_left = 0
    db.commit()
    assert reminders.find_due(db, NOW) == []
    u.paid_mocks_left, u.paid_mocks_expire_at = 1, NOW - DAY
    db.commit()
    assert reminders.find_due(db, NOW) == []


def test_telegram_user_gets_bot_message(db, make_user, sent):
    _buyer(db, make_user, paid_days_ago=3, email=None, telegram_id=555, locale="en")
    assert reminders.send_due(db, NOW)["sent"] == 1
    kind, tid, text, kb = sent[-1]
    assert (kind, tid) == ("tg", 555)
    assert text.startswith("Hi! You have 1 paid")
    assert kb["inline_keyboard"][1][0]["url"].startswith("http://test/api/reminders/unsubscribe?token=")


def test_failed_send_is_retried_later(db, make_user, monkeypatch, settings):
    u = _buyer(db, make_user, paid_days_ago=3, email=None, telegram_id=555)
    monkeypatch.setattr(notify, "send_message", lambda *a, **k: False)
    assert reminders.send_due(db, NOW) == {"sent": 0, "failed": 1}
    db.refresh(u)
    assert u.mock_reminders_sent == 0 and u.last_mock_reminder_at is None


def test_unsubscribe_link(client, db, make_user, sent):
    u = _buyer(db, make_user, paid_days_ago=3)
    link = reminders.unsubscribe_link(u)
    r = client.get(link.removeprefix("http://test"))
    assert r.status_code == 200 and "напоминаний о моках больше не будет" in r.text
    db.expire_all()
    assert db.get(User, u.id).reminders_opt_out is True
    assert reminders.find_due(db, NOW) == []
    assert client.get("/api/reminders/unsubscribe?token=bad").status_code == 400


def test_send_hours():
    assert reminders.in_send_hours(NOW)
    assert not reminders.in_send_hours(datetime(2026, 12, 10, 16, tzinfo=UTC))  # 21:00 Алматы
    assert not reminders.in_send_hours(datetime(2026, 12, 10, 4, tzinfo=UTC))  # 09:00 Алматы
