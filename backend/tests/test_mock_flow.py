import pytest

from app.mock import flow
from app.seed import seed_questions
from app.services import storage


@pytest.fixture()
def seeded(db, monkeypatch):
    seed_questions(db)
    monkeypatch.setattr(storage, "put_bytes", lambda *a, **k: None)
    monkeypatch.setattr(flow, "followup_generator", None)
    monkeypatch.setattr(flow, "on_submitted", None)
    return db


def _upload(client, h, sid, step, body=b"audio", repeat=False):
    return client.post(
        f"/api/mocks/{sid}/answers",
        headers=h,
        data={
            "part": step["part"],
            "order": step["order"],
            "client_duration": "5",
            "repeat_used": str(repeat).lower(),
            "notes": "my notes" if step["part"] == 2 else "",
        },
        files={"file": ("a.webm", body, "audio/webm")},
    )


def test_requires_consent(client, seeded, make_user, auth_header):
    u = make_user(consent_recordings=False)
    assert client.post("/api/mocks", headers=auth_header(u)).status_code == 403


def test_full_mock_flow(client, seeded, make_user, auth_header):
    u = make_user()
    h = auth_header(u)
    r = client.post("/api/mocks", headers=h)
    assert r.status_code == 200
    sid = r.json()["session_id"]

    # Повторный старт до окончания — тот же мок, второй не списывается
    assert client.post("/api/mocks", headers=h).json() == {"session_id": sid, "resumed": True}
    assert client.get("/api/me", headers=h).json()["free_mocks_left"] == 0

    step = client.get(f"/api/mocks/{sid}/state", headers=h).json()["step"]
    seen = []
    while step["type"] != "done":
        seen.append((step["part"], step["order"], step["type"]))
        if step["type"] == "question":
            assert step["speech"][-1]["text"]  # мок-TTS: текст отдаётся для озвучки браузером
        if step["type"] == "cue_card":
            assert len(step["cue_card"]["points"]) == 4 and step["rec"]["prep_sec"] == 60
        r = _upload(client, h, sid, step, repeat=step["part"] == 1)
        assert r.status_code == 200, r.text
        # Ретрай того же ответа идемпотентен
        assert _upload(client, h, sid, step).status_code == 200
        step = r.json()["step"]

    assert [s[0] for s in seen] == [1, 1, 1, 1, 2, 3, 3, 3, 3]
    assert step["speech"][0]["text"].startswith("Thank you")
    from app.models import MockSession

    s = seeded.get(MockSession, sid)
    seeded.refresh(s)
    assert s.status == "submitted" and s.finished_at and s.part2_notes == "my notes"
    assert len(s.answers) == 9
    # Без follow-up генератора все вопросы Part 3 — из банка, без повторов
    p3 = [a for a in s.answers if a.part == 3]
    assert all(not a.is_followup for a in p3) and len({a.question_id for a in p3}) == 4
    assert all(a.repeat_used for a in s.answers if a.part == 1)


def test_followup_used_when_generator_works(client, seeded, make_user, auth_header, monkeypatch):
    monkeypatch.setattr(flow, "followup_generator", lambda db, s, a: "Why do you think so?")
    u = make_user()
    h = auth_header(u)
    sid = client.post("/api/mocks", headers=h).json()["session_id"]
    step = client.get(f"/api/mocks/{sid}/state", headers=h).json()["step"]
    while step["type"] != "done":
        step = _upload(client, h, sid, step).json()["step"]
    from app.models import MockSession

    p3 = [a for a in seeded.get(MockSession, sid).answers if a.part == 3]
    assert [a.is_followup for a in p3] == [False, True, False, True]
    assert p3[1].question_text == "Why do you think so?"


def test_followup_failure_falls_back_to_bank(client, seeded, make_user, auth_header, monkeypatch):
    def boom(db, s, a):
        raise TimeoutError

    monkeypatch.setattr(flow, "followup_generator", boom)
    u = make_user()
    h = auth_header(u)
    sid = client.post("/api/mocks", headers=h).json()["session_id"]
    step = client.get(f"/api/mocks/{sid}/state", headers=h).json()["step"]
    n = 0
    while step["type"] != "done":
        r = _upload(client, h, sid, step)
        assert r.status_code == 200  # ошибка генерации не видна пользователю
        step = r.json()["step"]
        n += 1
    assert n == 9


def test_no_mocks_left(client, seeded, make_user, auth_header):
    u = make_user(free_mocks_left=0, paid_mocks_left=0)
    assert client.post("/api/mocks", headers=auth_header(u)).status_code == 402


def test_paid_mock_used_after_free(client, seeded, make_user, auth_header):
    u = make_user(free_mocks_left=0, paid_mocks_left=2)
    h = auth_header(u)
    assert client.post("/api/mocks", headers=h).status_code == 200
    assert client.get("/api/me", headers=h).json()["paid_mocks_left"] == 1


def test_expired_paid_mocks_not_spent(client, seeded, make_user, auth_header):
    from datetime import timedelta

    from app.models import utcnow

    u = make_user(free_mocks_left=0, paid_mocks_left=2, paid_mocks_expire_at=utcnow() - timedelta(days=1))
    assert client.post("/api/mocks", headers=auth_header(u)).status_code == 402


def test_wrong_step_rejected(client, seeded, make_user, auth_header):
    u = make_user()
    h = auth_header(u)
    sid = client.post("/api/mocks", headers=h).json()["session_id"]
    r = _upload(client, h, sid, {"part": 3, "order": 2})
    assert r.status_code == 409


def test_other_user_cannot_access(client, seeded, make_user, auth_header):
    a, b = make_user(), make_user()
    sid = client.post("/api/mocks", headers=auth_header(a)).json()["session_id"]
    assert client.get(f"/api/mocks/{sid}/state", headers=auth_header(b)).status_code == 404


def test_plan_part1_starts_with_core_topic(seeded):
    from app.models import Question

    plan = flow.build_plan(seeded)
    qs = [seeded.get(Question, qid) for qid in plan["part1"]]
    assert len(qs) == flow.PART1_COUNT
    assert qs[0].topic in flow.CORE_P1_TOPICS
    assert len({q.topic for q in qs}) == 2  # две темы по два вопроса


def test_plan_does_not_repeat_cards_for_user(seeded, make_user):
    from app.models import MockSession, Question

    u = make_user()
    n_cards = len([q for q in seeded.query(Question).filter_by(part=2, is_active=True)])
    seen = set()
    for _ in range(n_cards):
        plan = flow.build_plan(seeded, user_id=u.id)
        assert plan["part2"] not in seen
        seen.add(plan["part2"])
        seeded.add(MockSession(user_id=u.id, plan_json=plan, status="scored"))
        seeded.commit()
    # все карточки пройдены — банк идёт по второму кругу, а не падает
    assert flow.build_plan(seeded, user_id=u.id)["part2"] in seen
