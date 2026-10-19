"""Профиль текущего пользователя и согласие на запись голоса."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import User, utcnow
from app.schemas import UserOut, user_out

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
