"""Интервальное повторение слов: упрощённый SM-2 (как в Anki), чистые функции без БД.

Оценки: again — не вспомнил, hard — с трудом, good — вспомнил, easy — легко.
Новое слово (reps = 0): again → через 10 мин, hard/good → завтра, easy → через 3 дня.
Дальше интервал умножается на ease (2.5 у нового слова); again сбрасывает его на 1 день и снижает ease.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

RATINGS = ("again", "hard", "good", "easy")
MIN_EASE = 1.3
RELEARN_DELAY = timedelta(minutes=10)
# Слово считаем выученным, когда следующий показ не раньше чем через 3 недели
LEARNED_DAYS = 21


@dataclass
class CardState:
    reps: int = 0
    lapses: int = 0
    ease: float = 2.5
    interval_days: float = 0


def review(state: CardState, rating: str, now: datetime) -> tuple[CardState, datetime]:
    """Новое состояние карточки и когда её показать в следующий раз."""
    if rating not in RATINGS:
        raise ValueError(f"unknown rating {rating}")
    s = CardState(state.reps, state.lapses, state.ease, state.interval_days)
    if rating == "again":
        if s.reps > 0:
            s.lapses += 1
            s.ease = max(MIN_EASE, s.ease - 0.2)
        s.interval_days = 1 if s.reps > 0 else 0  # выученное раньше слово после повтора вернётся завтра
        s.reps += 1
        return s, now + RELEARN_DELAY
    if s.reps == 0 or s.interval_days < 1:
        s.interval_days = {"hard": 1, "good": 1, "easy": 3}[rating]
    elif rating == "hard":
        s.interval_days = s.interval_days * 1.2
        s.ease = max(MIN_EASE, s.ease - 0.15)
    elif rating == "good":
        s.interval_days = s.interval_days * s.ease
    else:
        s.interval_days = s.interval_days * s.ease * 1.3
        s.ease += 0.15
    s.interval_days = round(s.interval_days, 2)
    s.reps += 1
    return s, now + timedelta(days=s.interval_days)


def is_learned(interval_days: float) -> bool:
    return interval_days >= LEARNED_DAYS
