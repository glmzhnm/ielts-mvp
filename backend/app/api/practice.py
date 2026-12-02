"""Reading и Listening: список тестов, тест без ответов, сдача попытки, разбор, озвучка реплик Listening.

Доступ: тесты с "free": true открыты всем, остальные — тем, кто хоть раз покупал моки.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import PracticeAttempt, User
from app.payments.service import has_paid_orders
from app.practice import checking, content
from app.services import ratelimit
from app.services.speech import voice_item

router = APIRouter(prefix="/api/practice", tags=["practice"])


def _is_paying(db: Session, user: User) -> bool:
    # Ручные продажи (Kaspi) начисляются через админку без заказа — у таких есть срок платного баланса
    return user.paid_mocks_expire_at is not None or user.paid_mocks_left > 0 or has_paid_orders(db, user)


def _test_or_404(kind: str, code: str) -> dict:
    t = content.get_test(kind, code)
    if t is None:
        raise HTTPException(404, "unknown_test")
    return t


def _check_access(db: Session, user: User, t: dict) -> None:
    if not t.get("free") and not _is_paying(db, user):
        raise HTTPException(402, "practice_locked")


@router.get("")
def overview(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Тесты обоих видов и лучший результат пользователя по каждому тесту и каждой части."""
    paying = _is_paying(db, user)
    best: dict[tuple[str, str, int | None], PracticeAttempt] = {}
    for a in db.scalars(select(PracticeAttempt).where(PracticeAttempt.user_id == user.id)):
        k = (a.kind, a.test_code, a.part)
        if k not in best or a.correct > best[k].correct:
            best[k] = a

    def result(kind: str, code: str, part: int | None) -> dict | None:
        a = best.get((kind, code, part))
        return a and {"attempt_id": a.id, "correct": a.correct, "total": a.total, "band": a.band}

    out: dict[str, list] = {}
    for kind in content.KINDS:
        out[kind] = [
            {
                "code": code, "title": t["title"], "variant": t.get("variant"), "free": t.get("free", False),
                "minutes": t["minutes"],
                "locked": not t.get("free") and not paying, "best": result(kind, code, None),
                "parts": [
                    {"title": p["title"], "questions": len(content.part_numbers(p)), "best": result(kind, code, i + 1)}
                    for i, p in enumerate(t["parts"])
                ],
            }
            for code, t in content.tests(kind).items()
        ]  # fmt: skip
    return out


# Объявлен раньше /{kind}/{code}, иначе /attempts/<id> попал бы туда как kind=attempts
@router.get("/attempts/{attempt_id}")
def review(attempt_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Разбор: ответы, ключ, объяснения, цитаты-доказательства; для Listening — текст записи."""
    a = db.get(PracticeAttempt, attempt_id)
    if a is None or a.user_id != user.id:
        raise HTTPException(404, "not_found")
    t = _test_or_404(a.kind, a.test_code)
    parts, correct, total = checking.grade_parts(_parts(t, a.part), a.answers)
    first = 1 if a.part is None else a.part
    return {
        "id": a.id, "kind": a.kind, "test_code": a.test_code, "test_title": t["title"], "variant": t.get("variant"),
        "part": a.part,
        "correct": correct, "total": total, "band": checking.band(a.kind, correct, total, t.get("variant")),
        "duration_sec": a.duration_sec, "created_at": a.created_at,
        "parts": [{**p, "number": first + i} for i, p in enumerate(parts)],
        "voices": t.get("voices"),
    }  # fmt: skip


@router.get("/{kind}/{code}")
def get_test(kind: str, code: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    t = _test_or_404(kind, code)
    _check_access(db, user, t)
    return content.public_test(kind, t)


class AttemptIn(BaseModel):
    part: int | None = None  # None — весь тест
    answers: dict[str, str | list[str]] = Field(default_factory=dict, max_length=60)
    duration_sec: int | None = Field(default=None, ge=0, le=6 * 3600)

    @field_validator("answers")
    @classmethod
    def _short(cls, v: dict) -> dict:
        for val in v.values():
            items = val if isinstance(val, list) else [val]
            if len(items) > 5 or any(len(x) > 100 for x in items):
                raise ValueError("answer too long")
        return v


def _parts(t: dict, part: int | None) -> list[dict]:
    if part is None:
        return t["parts"]
    if not 1 <= part <= len(t["parts"]):
        raise HTTPException(400, "bad_part")
    return [t["parts"][part - 1]]


@router.post("/{kind}/{code}/attempts")
def submit(
    kind: str, code: str, body: AttemptIn, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    t = _test_or_404(kind, code)
    _check_access(db, user, t)
    ratelimit.enforce(f"practice:{user.id}", 60, 3600)
    _, correct, total = checking.grade_parts(_parts(t, body.part), body.answers)
    a = PracticeAttempt(user_id=user.id, kind=kind, test_code=code, part=body.part, answers=body.answers,
                        correct=correct, total=total, band=checking.band(kind, correct, total, t.get("variant")),
                        duration_sec=body.duration_sec)  # fmt: skip
    db.add(a)
    db.commit()
    return {"id": a.id, "correct": correct, "total": total, "band": a.band}


@router.get("/listening/{code}/parts/{part}/lines/{line}")
def listening_line(
    code: str, part: int, line: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    """Одна реплика записи голосом её говорящего. Озвучка кешируется — платим за неё один раз на всех."""
    t = _test_or_404("listening", code)
    _check_access(db, user, t)
    script = _parts(t, part)[0]["script"]
    if not 0 <= line < len(script):
        raise HTTPException(404, "bad_line")
    ratelimit.enforce(f"listening_audio:{user.id}", 1200, 3600)
    item = script[line]
    try:
        return voice_item(item["t"], t["voices"][item["v"]])
    except RuntimeError:
        raise HTTPException(503, "audio_unavailable") from None
