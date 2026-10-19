"""Сидинг банка вопросов из seed/questions.json. Идемпотентный: обновляет по полю code.

Запуск: `python -m app.seed` (в docker выполняется при старте backend).
"""

import json
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import session_factory
from app.models import Question

log = logging.getLogger(__name__)


def seed_questions(db: Session, path=None) -> int:
    path = path or get_settings().seed_dir / "questions.json"
    data = json.loads(open(path, encoding="utf-8").read())
    count = 0
    for item in data["questions"]:
        q = db.scalar(select(Question).where(Question.code == item["code"]))
        if q is None:
            q = Question(code=item["code"])
            db.add(q)
        if q.text != item["text"]:
            q.audio_key = None  # текст поменялся — старая озвучка не подходит
        q.part = item["part"]
        q.topic = item["topic"]
        q.text = item["text"]
        q.cue_card_points = item.get("cue_card_points")
        q.is_active = item.get("is_active", True)
        count += 1
    db.commit()
    return count


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    with session_factory() as db:
        print(f"seed: {seed_questions(db)} questions upserted")
