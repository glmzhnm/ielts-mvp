import time

import pytest

from app.mock import flow, followup
from app.models import Answer, MockSession
from app.providers.llm import MockLlm
from app.providers.stt import MockStt
from app.seed import seed_questions
from app.services import storage


@pytest.fixture()
def ctx(db, make_user, monkeypatch):
    seed_questions(db)
    monkeypatch.setattr(storage, "get_bytes", lambda key: b"audio-bytes")
    monkeypatch.setattr(followup, "get_stt", lambda: MockStt())
    monkeypatch.setattr(followup, "ensure_audio", lambda text, sid: None)
    u = make_user()
    s = MockSession(user_id=u.id, plan_json=flow.build_plan(db), status="in_progress")
    db.add(s)
    db.commit()
    a = Answer(session_id=s.id, part=3, order=1, question_text="Do people read less?", audio_key="k",
               mime_type="audio/webm")  # fmt: skip
    db.add(a)
    db.commit()
    return db, s, a


def test_clean_question():
    assert followup.clean_question(' "Why do you think so?" ') == "Why do you think so?"
    assert followup.clean_question("That's a great answer. Why?") is None  # похвала запрещена
    assert followup.clean_question("Tell me more.") is None  # не вопрос
    assert followup.clean_question("Why " * 30 + "?") is None  # слишком длинный


def test_generate_followup_saves_transcript(ctx, monkeypatch):
    db, s, a = ctx
    monkeypatch.setattr(followup, "get_llm", lambda: MockLlm())
    q = followup.generate_followup(db, s, a)
    assert q == "Why do you think that is?"
    db.refresh(a)
    assert a.transcript and a.words_json  # STT не придётся повторять в воркере


def test_generate_followup_timeout_returns_none(ctx, monkeypatch):
    db, s, a = ctx

    class SlowLlm(MockLlm):
        def complete(self, **kw):
            time.sleep(1.5)
            return super().complete(**kw)

    monkeypatch.setattr(followup, "get_llm", lambda: SlowLlm())
    monkeypatch.setattr(followup.get_settings(), "followup_timeout_sec", 0.5)
    t0 = time.monotonic()
    assert followup.generate_followup(db, s, a) is None
    assert time.monotonic() - t0 < 1.2  # не ждём медленную модель дольше дедлайна


def test_no_audio_no_followup(ctx):
    db, s, a = ctx
    a.audio_key = None
    assert followup.generate_followup(db, s, a) is None
