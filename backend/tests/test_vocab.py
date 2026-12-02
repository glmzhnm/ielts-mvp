from datetime import timedelta

import pytest

from app.models import Answer, MockSession, Question, UserWord, VocabWord, utcnow
from app.seed import seed_questions, seed_vocab
from app.services import srs


@pytest.fixture
def vocab(db):
    seed_vocab(db)


def test_srs_new_card_intervals():
    now = utcnow()
    for rating, days in (("hard", 1), ("good", 1), ("easy", 3)):
        s, due = srs.review(srs.CardState(), rating, now)
        assert s.interval_days == days and due == now + timedelta(days=days) and s.reps == 1
    s, due = srs.review(srs.CardState(), "again", now)
    assert (
        s.interval_days == 0 and due == now + srs.RELEARN_DELAY and s.lapses == 0
    )  # новое слово — не «забыл»


def test_srs_grows_and_lapses():
    now = utcnow()
    s = srs.CardState()
    for _ in range(4):
        s, _ = srs.review(s, "good", now)
    assert s.interval_days == pytest.approx(1 * 2.5**3, abs=0.05)  # 1 → 2.5 → 6.25 → 15.6
    s, _ = srs.review(s, "good", now)
    assert srs.is_learned(s.interval_days)
    s, due = srs.review(s, "again", now)
    assert s.interval_days == 1 and s.lapses == 1 and s.ease == pytest.approx(2.3)
    assert due == now + srs.RELEARN_DELAY
    with pytest.raises(ValueError):
        srs.review(s, "meh", now)


def test_seed_vocab_is_idempotent_and_deactivates(db, tmp_path):
    n = seed_vocab(db)
    assert n == db.query(VocabWord).count() > 100
    assert seed_vocab(db) == n
    one = tmp_path / "vocab.json"
    one.write_text(
        '{"topics": [{"code": "work", "title": {}, "question_topics": [], "words": ['
        '{"code": "work-workload", "word": "workload", "pos": "noun", "level": "B2", "definition": "d",'
        ' "example": "e", "ru": "r", "kk": "k"}]}]}',
        encoding="utf-8",
    )
    seed_vocab(db, one)
    assert db.query(VocabWord).filter_by(is_active=True).count() == 1
    assert db.query(VocabWord).count() == n  # старые слова не удаляются — на них могут ссылаться колоды


def test_vocab_flow(client, vocab, make_user, auth_header, db):
    h = auth_header(make_user())
    ov = client.get("/api/vocab", headers=h).json()
    assert ov["due"] == 0 and ov["added"] == 0 and len(ov["topics"]) == 12
    work = next(t for t in ov["topics"] if t["code"] == "work")
    assert work["words"] == 15 and work["title"]["ru"]

    words = client.get("/api/vocab/topics/work", headers=h).json()["words"]
    assert words[0]["word"] == "workload" and words[0]["kk"] and not words[0]["added"]
    ids = [w["id"] for w in words[:3]]
    r = client.post("/api/vocab/deck", json={"word_ids": ids + ids[:1]}, headers=h).json()
    assert r == {"added": 3, "due": 3}
    assert client.post("/api/vocab/deck", json={"word_ids": ids}, headers=h).json()["added"] == 0

    cards = client.get("/api/vocab/review", headers=h).json()
    assert {c["id"] for c in cards["cards"]} == set(ids) and cards["due"] == 3
    r = client.post(f"/api/vocab/review/{ids[0]}", json={"rating": "good"}, headers=h).json()
    assert r["interval_days"] == 1 and r["due"] == 2 and not r["learned"]
    r = client.post(f"/api/vocab/review/{ids[1]}", json={"rating": "again"}, headers=h).json()
    assert r["due"] == 1  # «снова» — слово вернётся через 10 минут, сейчас его уже нет в очереди
    assert client.post(f"/api/vocab/review/{ids[2]}", json={"rating": "bad"}, headers=h).status_code == 400

    client.delete(f"/api/vocab/deck/{ids[2]}", headers=h)
    ov = client.get("/api/vocab", headers=h).json()
    assert ov["added"] == 2 and ov["due"] == 0
    assert client.post(f"/api/vocab/review/{ids[2]}", json={"rating": "good"}, headers=h).status_code == 404
    assert client.get("/api/vocab/topics/nope", headers=h).status_code == 404


def test_learned_counts_in_overview(client, vocab, make_user, auth_header, db):
    u = make_user()
    w = db.query(VocabWord).filter_by(topic="travel").first()
    db.add(
        UserWord(user_id=u.id, word_id=w.id, interval_days=30, reps=5, due_at=utcnow() + timedelta(days=30))
    )
    db.commit()
    travel = next(
        t for t in client.get("/api/vocab", headers=auth_header(u)).json()["topics"] if t["code"] == "travel"
    )
    assert travel["added"] == 1 and travel["learned"] == 1


def test_decks_are_private(client, vocab, make_user, auth_header, db):
    a, b = make_user(), make_user()
    wid = db.query(VocabWord).first().id
    client.post("/api/vocab/deck", json={"word_ids": [wid]}, headers=auth_header(a))
    assert client.get("/api/vocab/review", headers=auth_header(b)).json()["cards"] == []
    assert (
        client.post(f"/api/vocab/review/{wid}", json={"rating": "good"}, headers=auth_header(b)).status_code
        == 404
    )


def test_word_audio_falls_back_to_text_with_mock_tts(client, vocab, make_user, auth_header, db):
    w = db.query(VocabWord).filter_by(code="phrases-it-depends-on").one()
    r = client.get(f"/api/vocab/words/{w.id}/audio", headers=auth_header(make_user())).json()
    assert r == {"url": None, "text": "It depends on"}


def test_topics_for_mock_put_part2_first(client, vocab, make_user, auth_header, db):
    seed_questions(db)
    u = make_user()
    s = MockSession(user_id=u.id, plan_json={}, status="scored")
    db.add(s)
    db.commit()
    p1 = db.query(Question).filter_by(part=1, topic="transport").first()
    p1b = db.query(Question).filter_by(part=1, topic="travel").first()
    p2 = db.query(Question).filter_by(part=2, topic="teacher").first()
    for i, q in enumerate((p1, p1b, p2)):
        db.add(Answer(session_id=s.id, part=q.part, order=i, question_id=q.id, question_text=q.text))
    db.commit()
    topics = client.get(f"/api/vocab/for-mock/{s.id}", headers=auth_header(u)).json()["topics"]
    # teacher (Part 2) есть в двух темах словаря, перевес Part 2 ставит их выше travel из Part 1
    assert [t["code"] for t in topics] == ["education", "people"]
    assert client.get(f"/api/vocab/for-mock/{s.id}", headers=auth_header(make_user())).status_code == 404
