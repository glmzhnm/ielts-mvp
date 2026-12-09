"""Профиль текущего пользователя и согласие на запись голоса."""

from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.i18n import normalize
from app.models import RealExamResult, User, utcnow
from app.schemas import UserOut, user_out
from app.services import account, passwords, ratelimit

router = APIRouter(prefix="/api/me", tags=["me"])


@router.get("", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user_out(user)


class ConsentIn(BaseModel):
    agree: bool


@router.post("/consent", response_model=UserOut)
def consent(body: ConsentIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not body.agree:
        raise HTTPException(400, "consent_required")
    user = db.merge(user)
    user.consent_recordings = True
    user.consent_at = utcnow()  # фиксируем момент согласия — это юридически важно
    db.commit()
    return user_out(user)


class LocaleIn(BaseModel):
    locale: str


@router.post("/locale", response_model=UserOut)
def set_locale(body: LocaleIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Язык, выбранный в интерфейсе: на нём пишутся следующие отчёты, письма и сообщения бота."""
    loc = normalize(body.locale)
    if loc is None:
        raise HTTPException(400, "unsupported_locale")
    user = db.merge(user)
    user.locale = loc
    db.commit()
    return user_out(user)


class DeleteIn(BaseModel):
    password: str | None = None


@router.post("/delete")
def delete_me(body: DeleteIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Удаление аккаунта самим пользователем. С паролем — только после его ввода (украденная сессия не сотрёт
    всё); у аккаунта через Telegram пароля нет — хватает подтверждения в интерфейсе."""
    ratelimit.enforce(f"delete_me:{user.id}", 5, 900)
    if user.password_hash and not passwords.verify_password(body.password or "", user.password_hash):
        raise HTTPException(403, "wrong_password")
    try:
        return {"deleted": True, **account.delete_account(db, user)}
    except account.ScoringInProgress as e:
        raise HTTPException(409, "scoring_in_progress") from e


# --- «Я сдал реальный экзамен» ---------------------------------------------------------------
# Реальные результаты — главный ориентир точности: админка сравнивает их с нашими баллами.


def _band(v: float | None) -> float | None:
    if v is not None and (v < 0 or v > 9 or v * 2 != int(v * 2)):
        raise ValueError("band must be 0..9 with step 0.5")
    return v


class RealExamIn(BaseModel):
    exam_date: date
    overall: float
    fluency: float | None = None
    lexical: float | None = None
    grammar: float | None = None
    pronunciation: float | None = None

    _bands = field_validator("overall", "fluency", "lexical", "grammar", "pronunciation")(_band)


def _real_out(r: RealExamResult) -> dict:
    return {
        "id": r.id,
        "exam_date": r.exam_date.date().isoformat(),
        **{k: getattr(r, k) for k in ("overall", "fluency", "lexical", "grammar", "pronunciation")},
    }


@router.get("/real-exams")
def list_real_exams(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(
        select(RealExamResult)
        .where(RealExamResult.user_id == user.id)
        .order_by(RealExamResult.exam_date.desc())
    )
    return [_real_out(r) for r in rows]


@router.post("/real-exams")
def add_real_exam(
    body: RealExamIn, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    if body.exam_date > date.today():
        raise HTTPException(400, "date_in_future")
    r = RealExamResult(
        user_id=user.id,
        exam_date=datetime.combine(body.exam_date, time(12, 0)),
        **body.model_dump(exclude={"exam_date"}),
    )
    db.add(r)
    db.commit()
    return _real_out(r)
