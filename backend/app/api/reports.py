"""Отчёт по моку: статус оценки, баллы, report_json."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import MockSession, User

router = APIRouter(prefix="/api/mocks", tags=["reports"])


@router.get("/{session_id}/report")
def report(session_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    s = db.get(MockSession, session_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "not_found")
    out: dict = {
        "session_id": s.id,
        "status": s.status,
        "started_at": s.started_at,
        "finished_at": s.finished_at,
    }
    if s.status == "scored" and s.score:
        # Запись могла быть удалена по сроку хранения (services/retention.py) — фронт тогда не предлагает «Послушать»
        with_audio = {a.id for a in s.answers if a.audio_key}
        report = dict(s.score.report_json)
        report["answers"] = [
            {**a, "has_audio": a.get("answer_id") in with_audio} for a in report.get("answers", [])
        ]
        out["report"] = report
    return out
