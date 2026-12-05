from datetime import timedelta

import pytest

from app import worker
from app.api import writing as writing_api
from app.models import Order, WritingCheck, utcnow
from app.writing import check, content

ESSAY = (
    "Nowadays many people work from home, and this trend has become more common since the pandemic.\n\n"
    "On the one hand, employees save time because they do not need to travel to the office every day. "
    "They can also organise their day in a flexible way, which is good for families with young children.\n\n"
    "On the other hand, some managers believe that staff are less productive at home. It is also harder "
    "to build a team when colleagues never meet in person, and some people read less books and feel lonely.\n\n"
    "In my opinion, a mix of office and home working is the best solution for most companies."
)


@pytest.mark.parametrize("t", list(content.tasks().values()), ids=list(content.tasks()))
def test_seed_tasks_are_consistent(t):
    assert t["task"] in content.TASKS and t["prompt"].strip()
    assert set(t["topic"]) == {"ru", "kk", "en"}
    if t["task"] == "academic1":
        v = t["visual"]
        assert v["type"] in ("bar", "line", "table") and v["title"]
        assert all(len(s["values"]) == len(v["categories"]) for s in v["series"])
    else:
        assert "visual" not in t
    assert (t["task"] == "general1") == ("greeting" in t)


def test_count_words_and_llm_task_text():
    assert content.count_words("It's a well-known fact: 25% of people don't agree.") == 9
    t = content.get_task("a1-cycling-cities")
    text = content.task_for_llm(t["task"], t["prompt"], t["visual"])
    assert "| 2025 | 71 | 47 | 68 | 6 |" in text and "Write at least 150 words." in text


def test_task_band_rounds_down_to_half():
    assert check.task_band([6, 6, 7, 7]) == 6.5
    assert check.task_band([6.5, 6.5, 7, 7]) == 6.5  # 6.75 → 6.5
    assert check.task_band([7, 7, 7, 7]) == 7.0
    assert check.task_band([5, 6, 6, 6]) == 5.5  # 5.75 → 5.5


def test_locate_skips_overlaps_and_ignores_case():
    text = "I think that I think so."
    first = check.locate(text, "I think", [])
    assert first == (0, 7)
    assert check.locate(text, "I think", [first]) == (13, 20)
    assert check.locate(text, "THAT", []) == (8, 12)
    assert check.locate(text, "missing", []) is None


@pytest.fixture()
def queued(monkeypatch):
    calls = []
    monkeypatch.setattr(writing_api, "on_submitted", lambda c: calls.append(c.id))
    return calls


def test_submit_check_and_view_result(client, make_user, auth_header, queued, db):
    u = make_user()
    r = client.post("/api/writing/checks", json={"task_code": "t2-remote-work", "essay": ESSAY, "duration_sec": 1500},
                    headers=auth_header(u))  # fmt: skip
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    assert queued == [cid]
    assert client.get(f"/api/writing/checks/{cid}", headers=auth_header(u)).json()["status"] == "queued"

    assert worker.check_writing(cid) == "done"
    data = client.get(f"/api/writing/checks/{cid}", headers=auth_header(u)).json()
    assert data["status"] == "done" and data["overall"] is not None
    assert set(data["bands"]) == set(check.CRITERIA)
    issue = next(i for i in data["report"]["issues"] if i["fragment"] == "read less books")
    assert data["essay"][issue["start"] : issue["end"]] == "read less books"
    assert len(data["report"]["paragraphs"]) == 4
    assert worker.check_writing(cid) == "already_done"

    ov = client.get("/api/writing", headers=auth_header(u)).json()
    remote = next(t for t in ov["tasks"] if t["code"] == "t2-remote-work")
    assert remote["best"] == {"check_id": cid, "overall": data["overall"]}
    assert ov["quota"]["used"] == 1 and ov["checks"][0]["id"] == cid

    other = make_user()
    assert client.get(f"/api/writing/checks/{cid}", headers=auth_header(other)).status_code == 404


def test_custom_task_and_validation(client, make_user, auth_header, queued):
    u = make_user()
    h = auth_header(u)
    ok = {
        "task": "task2",
        "prompt": "Some people think cities should ban cars. Do you agree?",
        "essay": ESSAY,
    }
    assert client.post("/api/writing/checks", json=ok, headers=h).status_code == 200
    assert (
        client.post("/api/writing/checks", json={**ok, "task": "task3"}, headers=h).json()["detail"]
        == "bad_task"
    )
    assert client.post("/api/writing/checks", json={**ok, "prompt": "short"}, headers=h).status_code == 400
    r = client.post("/api/writing/checks", json={**ok, "essay": "Too short essay."}, headers=h)
    assert r.json()["detail"] == "too_short"
    r = client.post("/api/writing/checks", json={"task_code": "nope", "essay": ESSAY}, headers=h)
    assert r.status_code == 404


def test_free_quota_failed_checks_and_retry(
    client, make_user, auth_header, queued, db, settings, monkeypatch
):
    settings.writing_free_checks = 2
    u = make_user()
    h = auth_header(u)
    body = {"task_code": "t2-ai-jobs", "essay": ESSAY}
    ids = [client.post("/api/writing/checks", json=body, headers=h).json()["id"] for _ in range(2)]
    r = client.post("/api/writing/checks", json=body, headers=h)
    assert r.status_code == 429 and r.json()["detail"] == "writing_quota"
    q = client.get("/api/writing", headers=h).json()["quota"]
    assert q["left"] == 0 and q["next_at"]

    # Неудачная проверка не считается в лимите; повтор снова занимает место
    monkeypatch.setattr(worker, "check_essay", lambda **k: (_ for _ in ()).throw(RuntimeError("llm down")))
    with pytest.raises(RuntimeError):
        worker.check_writing(ids[0])
    data = client.get(f"/api/writing/checks/{ids[0]}", headers=h).json()
    assert data["status"] == "failed" and data["can_retry"]
    assert client.get("/api/writing", headers=h).json()["quota"]["left"] == 1
    assert client.post(f"/api/writing/checks/{ids[1]}/retry", headers=h).status_code == 409  # ещё в очереди
    assert client.post(f"/api/writing/checks/{ids[0]}/retry", headers=h).json()["status"] == "queued"
    assert client.get("/api/writing", headers=h).json()["quota"]["left"] == 0

    # Проверки старше 30 дней лимит не занимают
    for c in db.query(WritingCheck).all():
        c.created_at = utcnow() - timedelta(days=31)
    db.commit()
    assert client.get("/api/writing", headers=h).json()["quota"]["left"] == 2


def test_paying_users_get_more_checks(client, make_user, auth_header, db, settings):
    settings.writing_free_checks, settings.writing_paid_checks = 2, 30
    u = make_user()
    assert client.get("/api/writing", headers=auth_header(u)).json()["quota"]["limit"] == 2
    db.add(
        Order(
            user_id=u.id,
            package_code="mock1",
            amount=299,
            currency="USD",
            status="paid",
            provider="fake_door",
        )
    )
    db.commit()
    assert client.get("/api/writing", headers=auth_header(u)).json()["quota"]["limit"] == 30
