"""Удаление аккаунта пользователем: личные данные и аудио стираются, заказы остаются обезличенными."""

from datetime import UTC, datetime

from sqlalchemy import func, select

from app.models import (
    Answer,
    MockSession,
    Order,
    PracticeAttempt,
    RealExamResult,
    Score,
    UsageEvent,
    User,
    WritingCheck,
)
from app.services import account, passwords


class FakeS3:
    """Минимальный S3: ключи с датой изменения (по умолчанию — давно)."""

    def __init__(self, keys):
        self.keys = keys if isinstance(keys, dict) else dict.fromkeys(keys, datetime(2026, 1, 1, tzinfo=UTC))

    def get_paginator(self, _name):
        s3 = self

        class P:
            def paginate(self, Bucket, Prefix):  # noqa: N803 — как в boto3
                yield {
                    "Contents": [
                        {"Key": k, "LastModified": m}
                        for k, m in sorted(s3.keys.items())
                        if k.startswith(Prefix)
                    ]
                }

        return P()

    def delete_objects(self, Bucket, Delete):  # noqa: N803
        for o in Delete["Objects"]:
            del self.keys[o["Key"]]


def _fill(db, u):
    s = MockSession(user_id=u.id, status="scored", finished_at=datetime(2026, 11, 1, tzinfo=UTC))
    db.add(s)
    db.flush()
    db.add(Answer(session_id=s.id, part=1, order=1, question_text="Q", audio_key=f"answers/{s.id}/1-1.webm"))
    db.add(
        Score(session_id=s.id, fluency=6, lexical=6, grammar=6, pronunciation=6, overall=6, model_version="t")
    )
    db.add(UsageEvent(session_id=s.id, provider="openai", operation="stt", cost_usd=0.01))
    db.add(PracticeAttempt(user_id=u.id, kind="reading", test_code="r1", answers={}, correct=1, total=40))
    db.add(WritingCheck(user_id=u.id, task="task2", prompt="P", essay="E", words=1))
    db.add(RealExamResult(user_id=u.id, exam_date=datetime(2026, 10, 1, tzinfo=UTC), overall=6.5))
    db.add(
        Order(user_id=u.id, package_code="mock1", amount=299, status="paid", provider="manual", contact="@me")
    )
    db.commit()
    return s.id


def test_delete_account(client, db, make_user, auth_header, monkeypatch):
    u = make_user(
        email="a@b.co", password_hash=passwords.hash_password("secret123"), name="A", paid_mocks_left=2
    )
    other = make_user(email="c@d.co")
    sid = _fill(db, u)
    other_sid = _fill(db, other)
    s3 = FakeS3([f"answers/{sid}/1-1.webm", f"answers/{sid}/2-1.mp4", f"answers/{other_sid}/1-1.webm"])
    monkeypatch.setattr(account.storage, "internal_client", lambda: s3)
    h = auth_header(u)

    assert client.post("/api/me/delete", headers=h, json={}).status_code == 403
    assert client.post("/api/me/delete", headers=h, json={"password": "wrong-pass"}).status_code == 403
    r = client.post("/api/me/delete", headers=h, json={"password": "secret123"})
    assert r.status_code == 200, r.text
    assert r.json() == {"deleted": True, "mocks": 1, "files": 2}
    assert set(s3.keys) == {f"answers/{other_sid}/1-1.webm"}

    db.expire_all()
    gone = db.get(User, u.id)
    assert gone.deleted_at and gone.email is None and gone.name is None and gone.password_hash is None
    assert gone.paid_mocks_left == 0 and not gone.consent_recordings
    for model in (MockSession, PracticeAttempt, WritingCheck, RealExamResult):
        assert db.scalar(select(func.count()).select_from(model).where(model.user_id == u.id)) == 0
    assert db.get(Score, sid) is None
    assert db.scalar(select(func.count()).select_from(Answer).where(Answer.session_id == sid)) == 0
    # Заказ остался для учёта, без контакта; себестоимость — без привязки к моку
    order = db.scalar(select(Order).where(Order.user_id == u.id))
    assert order.status == "paid" and order.contact is None
    assert db.scalar(select(func.count()).select_from(UsageEvent).where(UsageEvent.session_id.is_(None))) == 1
    # Чужие данные не тронуты
    assert db.get(Score, other_sid) is not None

    # Старая сессия больше не работает, войти по email нельзя, email снова свободен
    assert client.get("/api/me", headers=h).status_code == 401
    assert (
        client.post("/api/auth/login", json={"email": "a@b.co", "password": "secret123"}).status_code == 401
    )
    reg = client.post("/api/auth/register", json={"email": "a@b.co", "password": "secret123", "name": "A"})
    assert reg.status_code == 200


def test_delete_telegram_account_without_password(client, db, make_user, auth_header, monkeypatch):
    u = make_user(telegram_id=42, telegram_username="tg")
    monkeypatch.setattr(account.storage, "internal_client", lambda: FakeS3([]))
    assert client.post("/api/me/delete", headers=auth_header(u), json={}).status_code == 200
    db.expire_all()
    assert db.get(User, u.id).telegram_id is None


def test_delete_waits_for_scoring(client, db, make_user, auth_header, monkeypatch):
    u = make_user(telegram_id=7)
    db.add(MockSession(user_id=u.id, status="scoring", finished_at=datetime.now(UTC)))
    db.commit()
    monkeypatch.setattr(account.storage, "internal_client", lambda: FakeS3([]))
    assert client.post("/api/me/delete", headers=auth_header(u), json={}).status_code == 409
    db.expire_all()
    assert db.get(User, u.id).deleted_at is None
