"""Срок хранения записей: аудио старых моков удаляется, расшифровки и отчёт остаются."""

from datetime import UTC, datetime, timedelta

from app.models import Answer, MockSession, Score
from app.services import retention, storage
from tests.test_account import FakeS3

NOW = datetime(2026, 12, 9, 12, tzinfo=UTC)


def _mock(db, user, days_ago):
    s = MockSession(user_id=user.id, status="scored", finished_at=NOW - timedelta(days=days_ago))
    db.add(s)
    db.flush()
    a = Answer(session_id=s.id, part=1, order=1, question_text="Q", audio_key=f"answers/{s.id}/1-1.webm")
    db.add(a)
    db.flush()
    report = {"answers": [{"answer_id": a.id, "question": "Q", "tokens": []}]}
    db.add(
        Score(
            session_id=s.id,
            fluency=6,
            lexical=6,
            grammar=6,
            pronunciation=6,
            overall=6,
            model_version="t",
            report_json=report,
        )
    )
    db.commit()
    return s.id


def test_purge_old_audio(client, db, make_user, auth_header, monkeypatch, settings):
    u = make_user()
    old, fresh = _mock(db, u, 91), _mock(db, u, 89)
    s3 = FakeS3(
        {
            f"answers/{old}/1-1.webm": NOW - timedelta(days=91),
            f"answers/{fresh}/1-1.webm": NOW - timedelta(days=89),
            "mic-test/a.webm": NOW - timedelta(hours=25),
            "mic-test/b.webm": NOW - timedelta(hours=1),
        }
    )
    monkeypatch.setattr(storage, "internal_client", lambda: s3)

    assert retention.purge_old_audio(db, NOW) == {"mocks": 1, "files": 1, "mic_test": 1}
    assert set(s3.keys) == {f"answers/{fresh}/1-1.webm", "mic-test/b.webm"}
    db.expire_all()
    assert db.get(MockSession, old).answers[0].audio_key is None
    assert db.get(MockSession, old).answers[0].question_text == "Q"
    assert db.get(MockSession, fresh).answers[0].audio_key
    # Повторный запуск ничего не делает
    assert retention.purge_old_audio(db, NOW) == {"mocks": 0, "files": 0, "mic_test": 0}

    # Отчёт на месте, но «Послушать» для старого мока недоступно
    h = auth_header(u)
    assert (
        client.get(f"/api/mocks/{old}/report", headers=h).json()["report"]["answers"][0]["has_audio"] is False
    )
    assert (
        client.get(f"/api/mocks/{fresh}/report", headers=h).json()["report"]["answers"][0]["has_audio"]
        is True
    )


def test_retention_disabled(db, make_user, monkeypatch, settings):
    monkeypatch.setattr(settings, "audio_retention_days", 0)
    _mock(db, make_user(), 400)
    monkeypatch.setattr(storage, "internal_client", lambda: FakeS3([]))
    assert retention.purge_old_audio(db, NOW)["mocks"] == 0
