import re
from datetime import timedelta

import pytest

from app.models import PracticeAttempt, utcnow
from app.practice import checking, content

ALL_TESTS = [(kind, t) for kind in content.KINDS for t in content.tests(kind).values()]


def _flat(s: str) -> str:
    return " ".join(s.lower().split())


@pytest.mark.parametrize("kind,t", ALL_TESTS, ids=[f"{k}-{t['code']}" for k, t in ALL_TESTS])
def test_seed_content_is_consistent(kind, t):
    """Ключи, номера и цитаты в контенте: ошибка тут — это неверный разбор у всех пользователей."""
    numbers = [n for p in t["parts"] for n in content.part_numbers(p)]
    assert numbers == list(range(1, 41)), "вопросы должны идти 1–40 без пропусков"
    for p in t["parts"]:
        if kind == "reading":
            source = " ".join(par["text"] for ps in p["passages"] for par in ps["paragraphs"])
        else:
            source = " ".join(line["t"] for line in p["script"])
            assert all(line["v"] in t["voices"] for line in p["script"])
        for g in p["groups"]:
            assert g["type"] in ("tfng", "ynng", "mcq", "mcq_multi", "matching", "gap") and g["instructions"]
            keys = {o["key"] for o in g.get("options", [])}
            for q in g["questions"]:
                ns = content.question_numbers(q)
                assert q["explanation"] and q["evidence"], ns
                assert _flat(q["evidence"]) in _flat(source), f"Q{ns}: цитаты нет в тексте: {q['evidence']}"
                if g["type"] == "tfng":
                    assert q["answer"] in ("TRUE", "FALSE", "NOT GIVEN")
                elif g["type"] == "ynng":
                    assert q["answer"] in ("YES", "NO", "NOT GIVEN")
                elif g["type"] == "mcq":
                    assert q["answer"] in {o["key"] for o in q["options"]}
                elif g["type"] == "matching":
                    assert q["answer"] in keys
                elif g["type"] == "mcq_multi":
                    assert len(q["answer"]) == len(ns) and set(q["answer"]) <= {
                        o["key"] for o in q["options"]
                    }
                else:
                    assert any(f"{{{ns[0]}}}" in line for line in g["lines"]), f"Q{ns}: нет пропуска в тексте"
                    main = q["answer"][0]
                    if not g.get("allow_number"):
                        assert len(main.split()) <= g["max_words"], f"Q{ns}: ответ длиннее лимита"
                    if kind == "reading":  # «слова из текста» — ответ должен там быть
                        assert re.search(rf"\b{re.escape(main.lower())}\b", source.lower()), f"Q{ns}: {main}"


def test_normalize_and_optional_words():
    assert checking.is_gap_correct("  Flavour. ", ["flavour", "flavor"])
    assert checking.is_gap_correct("FLAVOR", ["flavour", "flavor"])
    assert checking.is_gap_correct("hives", ["(rooftop) hives"])
    assert checking.is_gap_correct("rooftop hives", ["(rooftop) hives"])
    assert not checking.is_gap_correct("", ["honey"])
    assert not checking.is_gap_correct("honey bees", ["honey"])
    assert checking.is_gap_correct("off peak", ["off-peak", "off peak"])


def test_check_question_types():
    mcq = {"n": 1, "answer": "B"}
    assert checking.check_question("mcq", mcq, "b") == {1: True}
    assert checking.check_question("mcq", mcq, None) == {1: False}
    multi = {"ns": [24, 25], "answer": ["B", "D"]}
    assert checking.check_question("mcq_multi", multi, ["D", "A"]) == {24: True, 25: False}
    assert checking.check_question("mcq_multi", multi, ["B", "D"]) == {24: True, 25: True}
    assert checking.check_question("mcq_multi", multi, ["B", "D", "A"]) == {
        24: False,
        25: False,
    }  # больше двух
    assert checking.check_question("gap", {"n": 7, "answer": ["honey"]}, ["honey"]) == {7: False}  # не строка


def test_band_tables():
    assert checking.band("listening", 40, 40) == 9
    assert checking.band("listening", 30, 40) == 7
    assert checking.band("reading", 30, 40) == 7
    assert checking.band("reading", 29, 40) == 6.5
    assert checking.band("reading", 0, 40) == 0
    assert checking.band("reading", 12, 13) is None  # за одну часть балл не считается
    # General Training: на тот же балл нужно больше верных ответов
    assert checking.band("reading", 30, 40, "general") == 6
    assert checking.band("reading", 29, 40, "general") == 5.5
    assert checking.band("reading", 40, 40, "general") == 9
    assert checking.band("reading", 39, 40, "general") == 8.5
    assert checking.band("listening", 30, 40, "general") == 7  # у Listening одна таблица


def _key_answers(t, part=None):
    parts = t["parts"] if part is None else [t["parts"][part - 1]]
    out = {}
    for p in parts:
        for g in p["groups"]:
            for q in g["questions"]:
                ns = content.question_numbers(q)
                out[str(ns[0])] = q["answer"][0] if g["type"] == "gap" else q["answer"]
    return out


def test_public_test_hides_answers_and_script(client, make_user, auth_header):
    h = auth_header(make_user())
    r = client.get("/api/practice/listening/test-1", headers=h).json()
    text = str(r)
    assert "explanation" not in text and "evidence" not in text and "'answer'" not in text
    assert "script" not in r["parts"][0] and r["parts"][0]["lines"] > 0 and r["parts"][0]["questions"] == 10
    reading = client.get("/api/practice/reading/academic-1", headers=h).json()
    assert reading["variant"] == "academic" and reading["parts"][0]["passages"][0]["paragraphs"]
    assert "'answer'" not in str(reading["parts"][0]["groups"])
    assert client.get("/api/practice/reading/nope", headers=h).status_code == 404
    assert client.get("/api/practice/writing/academic-1", headers=h).status_code == 404


def test_full_test_perfect_score_and_review(client, make_user, auth_header, db):
    u = make_user()
    h = auth_header(u)
    t = content.get_test("reading", "academic-1")
    r = client.post("/api/practice/reading/academic-1/attempts", json={"answers": _key_answers(t), "duration_sec": 3000},
                    headers=h).json()  # fmt: skip
    assert r["correct"] == 40 and r["total"] == 40 and r["band"] == 9
    rev = client.get(f"/api/practice/attempts/{r['id']}", headers=h).json()
    assert rev["band"] == 9 and len(rev["parts"]) == 3 and rev["parts"][2]["number"] == 3
    q1 = rev["parts"][0]["groups"][0]["questions"][0]
    assert q1["result"] == {"1": True} and q1["explanation"] and q1["answer_display"] == "TRUE"
    assert (
        client.get(f"/api/practice/attempts/{r['id']}", headers=auth_header(make_user())).status_code == 404
    )


def test_general_training_several_texts_and_band(client, make_user, auth_header):
    h = auth_header(make_user())
    r = client.get("/api/practice/reading/general-1", headers=h).json()
    assert r["variant"] == "general" and len(r["parts"][0]["passages"]) == 2
    t = content.get_test("reading", "general-1")
    answers = _key_answers(t)
    for n in ("1", "2", "3", "4", "5", "6", "7", "8", "9", "10"):
        answers.pop(n)
    res = client.post("/api/practice/reading/general-1/attempts", json={"answers": answers}, headers=h).json()
    assert res["correct"] == 30 and res["band"] == 6  # в Academic 30 из 40 — это 7.0
    rev = client.get(f"/api/practice/attempts/{res['id']}", headers=h).json()
    assert rev["variant"] == "general" and rev["band"] == 6
    assert rev["parts"][1]["passages"][0]["paragraphs"][0]["heading"] == "Your first day"


def test_single_part_listening_with_mistakes(client, make_user, auth_header, db):
    h = auth_header(make_user())
    t = content.get_test("listening", "test-1")
    answers = _key_answers(t, part=1)
    answers["3"] = "bs7 4qt."  # регистр и точка не важны
    answers["5"] = "teacher"  # ловушка: он учился на учителя, но работает медбратом
    answers["10"] = "8.00"
    r = client.post(
        "/api/practice/listening/test-1/attempts", json={"part": 1, "answers": answers}, headers=h
    ).json()
    assert r == {**r, "correct": 8, "total": 10, "band": None}
    rev = client.get(f"/api/practice/attempts/{r['id']}", headers=h).json()
    assert len(rev["parts"]) == 1 and rev["parts"][0]["number"] == 1
    assert rev["parts"][0]["script"][0]["v"] == "rec" and rev["voices"]["rec"]["name"]
    gap = rev["parts"][0]["groups"][0]["questions"]
    assert (
        gap[4]["your"] == "teacher"
        and gap[4]["result"] == {"5": False}
        and gap[4]["answer_display"] == "nurse"
    )
    assert (
        client.post(
            "/api/practice/listening/test-1/attempts", json={"part": 9, "answers": {}}, headers=h
        ).status_code
        == 400
    )


def test_overview_best_results(client, make_user, auth_header, db):
    u = make_user()
    h = auth_header(u)
    for correct in (5, 9, 7):
        db.add(PracticeAttempt(user_id=u.id, kind="reading", test_code="academic-1", part=1, answers={},
                               correct=correct, total=13, created_at=utcnow() - timedelta(minutes=correct)))  # fmt: skip
    db.commit()
    ov = client.get("/api/practice", headers=h).json()
    reading = ov["reading"][0]
    assert reading["code"] == "academic-1" and not reading["locked"] and reading["best"] is None
    assert reading["parts"][0]["best"]["correct"] == 9 and reading["parts"][1]["best"] is None
    assert ov["listening"][0]["parts"][3]["questions"] == 10


def test_paid_tests_are_locked_for_non_buyers(client, make_user, auth_header, monkeypatch):
    paid = {**content.get_test("reading", "academic-1"), "code": "academic-2", "free": False}
    monkeypatch.setitem(content.tests("reading"), "academic-2", paid)
    h = auth_header(make_user())
    assert client.get("/api/practice/reading/academic-2", headers=h).status_code == 402
    assert next(
        x for x in client.get("/api/practice", headers=h).json()["reading"] if x["code"] == "academic-2"
    )["locked"]
    buyer = auth_header(make_user(paid_mocks_left=1))
    assert client.get("/api/practice/reading/academic-2", headers=buyer).status_code == 200


def test_listening_line_audio_falls_back_to_text(client, make_user, auth_header):
    h = auth_header(make_user())
    r = client.get("/api/practice/listening/test-1/parts/1/lines/0", headers=h).json()
    assert r["url"] is None and r["text"].startswith("Good morning, Riverside")
    assert client.get("/api/practice/listening/test-1/parts/1/lines/999", headers=h).status_code == 404
