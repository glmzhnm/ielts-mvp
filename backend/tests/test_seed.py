from sqlalchemy import func, select

from app.models import Question
from app.seed import seed_questions


def test_seed_idempotent(db):
    n = seed_questions(db)
    assert n >= 10
    seed_questions(db)
    assert db.scalar(select(func.count()).select_from(Question)) == n
    card = db.scalar(select(Question).where(Question.part == 2))
    assert card.cue_card_points and len(card.cue_card_points) == 4
