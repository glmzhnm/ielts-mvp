"""Словарь IELTS: темы, слова, личная колода и интервальное повторение. Доступ бесплатный."""

import json
from datetime import datetime
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models import Answer, MockSession, Question, User, UserWord, VocabWord, utcnow
from app.services import ratelimit, srs
from app.services.speech import speech_item

router = APIRouter(prefix="/api/vocab", tags=["vocab"])

REVIEW_BATCH = 20


@lru_cache
def topics_meta() -> list[dict]:
    """Темы из seed/vocab.json в их порядке: code, title {ru,kk,en}, question_topics."""
    data = json.loads((get_settings().seed_dir / "vocab.json").read_text(encoding="utf-8"))
    return [{k: t[k] for k in ("code", "title", "question_topics")} for t in data["topics"]]


def _topic(code: str) -> dict:
    t = next((t for t in topics_meta() if t["code"] == code), None)
    if t is None:
        raise HTTPException(404, "unknown_topic")
    return t


def _word_out(w: VocabWord, uw: UserWord | None = None) -> dict:
    return {
        "id": w.id, "word": w.word, "pos": w.pos, "level": w.level, "definition": w.definition,
        "example": w.example, "ru": w.ru, "kk": w.kk, "topic": w.topic,
        "added": uw is not None, "learned": uw is not None and srs.is_learned(uw.interval_days),
    }  # fmt: skip


def _due_count(db: Session, user: User, now: datetime) -> int:
    return db.scalar(
        select(func.count()).select_from(UserWord).where(UserWord.user_id == user.id, UserWord.due_at <= now)
    )


@router.get("")
def overview(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    total = dict(
        db.execute(
            select(VocabWord.topic, func.count())
            .where(VocabWord.is_active.is_(True))
            .group_by(VocabWord.topic)
        ).all()
    )
    mine = db.execute(
        select(VocabWord.topic, UserWord.interval_days)
        .join(UserWord, UserWord.word_id == VocabWord.id)
        .where(UserWord.user_id == user.id, VocabWord.is_active.is_(True))
    ).all()
    added: dict[str, int] = {}
    learned: dict[str, int] = {}
    for topic, interval in mine:
        added[topic] = added.get(topic, 0) + 1
        learned[topic] = learned.get(topic, 0) + srs.is_learned(interval)
    return {
        "topics": [
            {
                **t,
                "words": total.get(t["code"], 0),
                "added": added.get(t["code"], 0),
                "learned": learned.get(t["code"], 0),
            }
            for t in topics_meta()
        ],  # fmt: skip
        "added": sum(added.values()),
        "learned": sum(learned.values()),
        "due": _due_count(db, user, utcnow()),
    }


@router.get("/topics/{code}")
def topic_words(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    t = _topic(code)
    words = db.scalars(
        select(VocabWord)
        .where(VocabWord.topic == code, VocabWord.is_active.is_(True))
        .order_by(VocabWord.sort)
    ).all()
    mine = {
        uw.word_id: uw
        for uw in db.scalars(
            select(UserWord).where(UserWord.user_id == user.id, UserWord.word_id.in_([w.id for w in words]))
        )
    }
    return {**t, "words": [_word_out(w, mine.get(w.id)) for w in words]}


class DeckIn(BaseModel):
    word_ids: list[int] = Field(min_length=1, max_length=200)


@router.post("/deck")
def add_to_deck(body: DeckIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Добавить слова в колоду (повторное добавление ничего не меняет). Новые слова доступны к повторению сразу."""
    ids = set(
        db.scalars(select(VocabWord.id).where(VocabWord.id.in_(body.word_ids), VocabWord.is_active.is_(True)))
    )
    have = set(
        db.scalars(select(UserWord.word_id).where(UserWord.user_id == user.id, UserWord.word_id.in_(ids)))
    )
    now = utcnow()
    for wid in ids - have:
        db.add(UserWord(user_id=user.id, word_id=wid, due_at=now))
    try:
        db.commit()
    except IntegrityError:  # двойное нажатие: параллельный запрос уже добавил эти слова
        db.rollback()
    return {"added": len(ids - have), "due": _due_count(db, user, now)}


@router.delete("/deck/{word_id}")
def remove_from_deck(word_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    uw = db.scalar(select(UserWord).where(UserWord.user_id == user.id, UserWord.word_id == word_id))
    if uw is not None:
        db.delete(uw)
        db.commit()
    return {"ok": True}


@router.get("/review")
def review_cards(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Слова, которые пора повторить: сначала самые просроченные."""
    now = utcnow()
    rows = db.scalars(
        select(UserWord)
        .join(VocabWord, VocabWord.id == UserWord.word_id)
        .where(UserWord.user_id == user.id, UserWord.due_at <= now, VocabWord.is_active.is_(True))
        .order_by(UserWord.due_at)
        .limit(REVIEW_BATCH)
    ).all()
    return {"cards": [_word_out(uw.word, uw) for uw in rows], "due": _due_count(db, user, now)}


class ReviewIn(BaseModel):
    rating: str


@router.post("/review/{word_id}")
def review_word(
    word_id: int, body: ReviewIn, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    if body.rating not in srs.RATINGS:
        raise HTTPException(400, "bad_rating")
    uw = db.scalar(
        select(UserWord).where(UserWord.user_id == user.id, UserWord.word_id == word_id).with_for_update()
    )
    if uw is None:
        raise HTTPException(404, "not_in_deck")
    now = utcnow()
    state, due = srs.review(srs.CardState(uw.reps, uw.lapses, uw.ease, uw.interval_days), body.rating, now)
    uw.reps, uw.lapses, uw.ease, uw.interval_days = state.reps, state.lapses, state.ease, state.interval_days
    uw.due_at, uw.last_reviewed_at = due, now
    db.commit()
    return {
        "interval_days": state.interval_days,
        "due_at": due,
        "learned": srs.is_learned(state.interval_days),
        "due": _due_count(db, user, now),
    }


@router.get("/words/{word_id}/audio")
def word_audio(word_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Произношение слова: озвучка кешируется в S3 по тексту, платим за неё один раз на всё приложение."""
    w = db.get(VocabWord, word_id)
    if w is None:
        raise HTTPException(404, "not_found")
    ratelimit.enforce(f"vocab_audio:{user.id}", 120, 3600)
    return speech_item(w.word.replace("...", "").strip())


@router.get("/for-mock/{session_id}")
def topics_for_mock(
    session_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    """Темы словаря, которые подходят к вопросам этого мока: тема карточки Part 2 первой."""
    s = db.get(MockSession, session_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "not_found")
    rows = db.execute(
        select(Answer.part, Question.topic)
        .join(Question, Question.id == Answer.question_id)
        .where(Answer.session_id == session_id)
    ).all()
    weight: dict[str, int] = {}
    for part, qtopic in rows:
        for t in topics_meta():
            if qtopic in t["question_topics"]:
                weight[t["code"]] = weight.get(t["code"], 0) + (5 if part == 2 else 1)
    best = sorted(weight, key=lambda c: -weight[c])[:2]
    return {"topics": [_topic(c) for c in best]}
