from app import worker
from app.mock import flow
from app.models import MockSession, Score
from app.seed import seed_questions
from app.services import storage


def test_score_session_end_to_end(db, make_user, monkeypatch):
    seed_questions(db)
    monkeypatch.setattr(storage, "get_bytes", lambda key: b"fake-audio-" + key.encode())
    notified = []
    monkeypatch.setattr(worker.notify, "send_report_ready", lambda *a: notified.append(a))
    u = make_user(telegram_id=42)
    s = MockSession(user_id=u.id, plan_json=flow.build_plan(db), status="in_progress")
    db.add(s)
    db.commit()
    for part, order in flow.sequence(s.plan_json):
        if part == 3:
            flow.resolve_part3(db, s, order, None)
        flow.save_answer(db, s, part=part, order=order, audio_key=f"answers/{s.id}/{part}-{order}.webm",
                         mime_type="audio/webm", duration_sec=20, repeat_used=False)  # fmt: skip
    s.status = "submitted"
    db.commit()

    assert worker.score_session(s.id) == "scored"
    db.expire_all()
    s = db.get(MockSession, s.id)
    sc = db.get(Score, s.id)
    assert s.status == "scored" and sc is not None
    assert sc.report_json["answers"] and sc.model_version.startswith("pipeline-v1")
    assert all(a.transcript for a in s.answers)  # расшифровки сохранены
    assert notified and notified[0][0] == 42
    assert worker.score_session(s.id) == "already_scored"


def test_score_session_marks_failed(db, make_user, monkeypatch):
    seed_questions(db)
    u = make_user()
    s = MockSession(user_id=u.id, plan_json=flow.build_plan(db), status="submitted")
    db.add(s)
    db.commit()

    def boom(*a, **k):
        raise RuntimeError("llm down")

    monkeypatch.setattr(worker, "score_answers", boom)
    try:
        worker.score_session(s.id)
    except RuntimeError:
        pass
    db.expire_all()
    s = db.get(MockSession, s.id)
    assert s.status == "failed" and "llm down" in s.error
