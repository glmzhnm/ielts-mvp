"""API мок-экзамена: старт, текущий шаг, загрузка ответа, список моих моков, аудио ответа."""

import logging
from datetime import timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.mock import flow
from app.models import Answer, MockSession, User, utcnow
from app.payments.service import paid_not_expired
from app.services import audio, ratelimit, storage

router = APIRouter(prefix="/api/mocks", tags=["mocks"])
log = logging.getLogger(__name__)

MAX_ANSWER_BYTES = 15 * 1024 * 1024  # 2 минуты mp4/aac с iOS с запасом
RESUME_WINDOW = timedelta(hours=3)  # незаконченный мок можно продолжить в течение 3 часов


def _own_session(db: Session, session_id: str, user: User) -> MockSession:
    s = db.get(MockSession, session_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "not_found")
    return s


def _step_or_http(db: Session, s: MockSession) -> dict:
    try:
        return {"session_id": s.id, "status": s.status, "step": flow.current_step(db, s)}
    except flow.FlowError as e:
        raise HTTPException(e.status, e.code) from e


@router.post("")
def start_mock(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    if not user.consent_recordings:
        raise HTTPException(403, "consent_required")

    # Незаконченный свежий мок — продолжаем его, а не списываем новый
    active = db.scalar(
        select(MockSession)
        .where(MockSession.user_id == user.id, MockSession.status == "in_progress")
        .order_by(MockSession.started_at.desc())
    )
    if active is not None:
        started = (
            active.started_at
            if active.started_at.tzinfo
            else active.started_at.replace(tzinfo=utcnow().tzinfo)
        )
        if utcnow() - started < RESUME_WINDOW:
            return {"session_id": active.id, "resumed": True}

    # Старт мока дёргает платный TTS — ограничиваем частоту
    ratelimit.enforce(f"mock_start:{user.id}", 5, 3600)

    # Списание атомарным UPDATE ... WHERE остаток > 0: два параллельных запроса не потратят один мок дважды
    is_free = (
        db.execute(
            update(User)
            .where(User.id == user.id, User.free_mocks_left > 0)
            .values(free_mocks_left=User.free_mocks_left - 1)
        ).rowcount
        == 1
    )
    if not is_free:
        paid = db.execute(
            update(User)
            .where(User.id == user.id, User.paid_mocks_left > 0, paid_not_expired(utcnow()))
            .values(paid_mocks_left=User.paid_mocks_left - 1)
            # "fetch": сравнение дат в Python ломается на naive/aware (SQLite) — пусть решает БД
            .execution_options(synchronize_session="fetch")
        ).rowcount
        if paid != 1:
            db.rollback()
            raise HTTPException(402, "no_mocks_left")
    try:
        plan = flow.build_plan(db, user_id=user.id)
    except flow.FlowError as e:
        db.rollback()
        raise HTTPException(e.status, e.code) from e
    s = MockSession(user_id=user.id, plan_json=plan, part2_topic_id=plan["part2"], is_free=is_free)
    db.add(s)
    db.commit()
    return {"session_id": s.id, "resumed": False}


@router.get("")
def my_mocks(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(
        select(MockSession)
        .where(MockSession.user_id == user.id)
        .order_by(MockSession.started_at.desc())
        .limit(50)
    )
    return [
        {
            "id": s.id,
            "status": s.status,
            "started_at": s.started_at,
            "finished_at": s.finished_at,
            "overall": s.score.overall if s.score else None,
        }
        for s in rows
    ]


@router.get("/{session_id}/state")
def state(session_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return _step_or_http(db, _own_session(db, session_id, user))


@router.post("/{session_id}/answers")
def upload_answer(
    session_id: str,
    part: int = Form(...),
    order: int = Form(...),
    client_duration: float | None = Form(None),
    repeat_used: bool = Form(False),
    notes: str | None = Form(None),
    file: UploadFile = File(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    s = _own_session(db, session_id, user)
    ratelimit.enforce(f"answer:{user.id}", 60, 3600)
    data = file.file.read()  # sync-роут: FastAPI выполняет его в пуле потоков, event loop не блокируется
    if len(data) > MAX_ANSWER_BYTES:
        raise HTTPException(413, "file_too_large")
    mime = file.content_type or "audio/webm"
    ext = audio.ext_for(mime)
    key = f"answers/{s.id}/{part}-{order}.{ext}"
    if data:
        storage.put_bytes(key, data, mime)
    duration = audio.probe_duration(data, ext) if data else 0.0
    try:
        ans = flow.save_answer(
            db,
            s,
            part=part,
            order=order,
            audio_key=key if data else None,
            mime_type=mime,
            duration_sec=duration if duration is not None else client_duration,
            repeat_used=repeat_used,
            notes=notes,
        )
        flow.prepare_next(db, s, ans)
    except flow.FlowError as e:
        raise HTTPException(e.status, e.code) from e
    return _step_or_http(db, s)


@router.get("/{session_id}/answers/{answer_id}/audio")
def answer_audio(
    session_id: str, answer_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    """Короткоживущая ссылка на запись ответа — только владельцу мока."""
    s = _own_session(db, session_id, user)
    a = db.get(Answer, answer_id)
    if a is None or a.session_id != s.id or not a.audio_key:
        raise HTTPException(404, "not_found")
    return {"url": storage.presigned_url(a.audio_key)}
