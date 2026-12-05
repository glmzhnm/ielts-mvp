"""Writing: задания, сдача ответа на AI-проверку (очередь RQ), результат проверки.

Доступ «бесплатно с лимитом»: проверок за скользящие 30 дней — writing_free_checks, у тех, кто покупал моки, —
writing_paid_checks. Неудачные проверки не считаются. Задания открыты всем; можно проверить и своё задание.
"""

import logging
from collections.abc import Callable
from datetime import UTC, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.practice import is_paying
from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models import User, WritingCheck, utcnow
from app.services import ratelimit
from app.writing import content

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/writing", tags=["writing"])

WINDOW = timedelta(days=30)
MIN_ESSAY_WORDS = 50  # меньше — проверять нечего
MAX_ESSAY_WORDS = 1000
STUCK_AFTER = timedelta(minutes=15)  # проверка в очереди дольше — можно перезапустить

# Хук постановки проверки в очередь (подключается в main.py: app.worker.enqueue_writing)
on_submitted: Callable[[WritingCheck], None] | None = None


def _aware(dt):
    # SQLite отдаёт время без пояса; в Postgres оно с поясом
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=UTC)


def quota(db: Session, user: User) -> dict:
    s = get_settings()
    paying = is_paying(db, user)
    limit = s.writing_paid_checks if paying else s.writing_free_checks
    used_at = list(
        db.scalars(
            select(WritingCheck.created_at)
            .where(
                WritingCheck.user_id == user.id,
                WritingCheck.created_at >= utcnow() - WINDOW,
                WritingCheck.status != "failed",
            )  # fmt: skip
            .order_by(WritingCheck.created_at)
        )
    )
    used = len(used_at)
    # Когда освободится следующая проверка: истечёт самая старая из тех, что сверх лимита
    next_at = _aware(used_at[used - limit]) + WINDOW if limit > 0 and used >= limit else None
    return {
        "used": used, "limit": limit, "left": max(0, limit - used), "next_at": next_at, "paying": paying,
        "paid_limit": s.writing_paid_checks,
    }  # fmt: skip


def _enforce_quota(db: Session, user: User) -> None:
    if quota(db, user)["left"] <= 0:
        raise HTTPException(429, "writing_quota")


def _public_task(t: dict) -> dict:
    return {
        "code": t["code"], "task": t["task"], "type": t["type"], "topic": t["topic"], "prompt": t["prompt"],
        "tail": content.TAILS[t["task"]], "visual": t.get("visual"), "greeting": t.get("greeting"),
        "minutes": content.MINUTES[t["task"]], "min_words": content.MIN_WORDS[t["task"]],
    }  # fmt: skip


def _row(c: WritingCheck) -> dict:
    t = content.get_task(c.task_code) if c.task_code else None
    return {
        "id": c.id, "task": c.task, "task_code": c.task_code, "topic": t and t["topic"],
        "prompt_preview": c.prompt[:140], "status": c.status, "overall": c.overall, "words": c.words,
        "created_at": c.created_at,
    }  # fmt: skip


@router.get("")
def overview(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    checks = list(
        db.scalars(
            select(WritingCheck)
            .where(WritingCheck.user_id == user.id)
            .order_by(WritingCheck.created_at.desc())
        )
    )
    best: dict[str, WritingCheck] = {}
    for c in checks:
        if (
            c.task_code
            and c.overall is not None
            and (c.task_code not in best or c.overall > best[c.task_code].overall)
        ):
            best[c.task_code] = c
    return {
        "tasks": [
            {**_public_task(t), "best": (b := best.get(code)) and {"check_id": b.id, "overall": b.overall}}
            for code, t in content.tasks().items()
        ],
        "quota": quota(db, user),
        "checks": [_row(c) for c in checks[:30]],
    }


@router.get("/tasks/{code}")
def get_task(code: str, user: User = Depends(current_user)) -> dict:
    t = content.get_task(code)
    if t is None:
        raise HTTPException(404, "unknown_task")
    return _public_task(t)


class CheckIn(BaseModel):
    task_code: str | None = None
    # Своё задание: вид и текст задания. Для academic1 график словами в тексте задания
    task: str | None = None
    prompt: str | None = Field(default=None, max_length=2000)
    essay: str = Field(max_length=8000)
    duration_sec: int | None = Field(default=None, ge=0, le=6 * 3600)


def _enqueue(c: WritingCheck) -> None:
    if on_submitted is None:
        return
    try:
        on_submitted(c)
    except Exception:  # noqa: BLE001 — проверка останется в очереди, её можно перезапустить
        log.exception("failed to enqueue writing check %s", c.id)


@router.post("/checks")
def submit(body: CheckIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    if body.task_code:
        t = content.get_task(body.task_code)
        if t is None:
            raise HTTPException(404, "unknown_task")
        task, prompt = t["task"], t["prompt"]
    else:
        task, prompt = body.task, (body.prompt or "").strip()
        if task not in content.TASKS:
            raise HTTPException(400, "bad_task")
        if len(prompt) < 20:
            raise HTTPException(400, "prompt_too_short")
    words = content.count_words(body.essay)
    if words < MIN_ESSAY_WORDS:
        raise HTTPException(400, "too_short")
    if words > MAX_ESSAY_WORDS:
        raise HTTPException(400, "too_long")
    ratelimit.enforce(f"writing:{user.id}", 10, 3600)
    _enforce_quota(db, user)
    c = WritingCheck(user_id=user.id, task=task, task_code=body.task_code, prompt=prompt, essay=body.essay.strip(),
                     words=words, duration_sec=body.duration_sec, status="queued")  # fmt: skip
    db.add(c)
    db.commit()
    _enqueue(c)
    return {"id": c.id, "status": c.status}


def _own(db: Session, user: User, check_id: str) -> WritingCheck:
    c = db.get(WritingCheck, check_id)
    if c is None or c.user_id != user.id:
        raise HTTPException(404, "not_found")
    return c


@router.get("/checks/{check_id}")
def get_check(check_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    c = _own(db, user, check_id)
    t = content.get_task(c.task_code) if c.task_code else None
    stuck = c.status in ("queued", "checking") and utcnow() - _aware(c.created_at) > STUCK_AFTER
    return {
        **_row(c), "prompt": c.prompt, "tail": content.TAILS[c.task], "visual": t and t.get("visual"),
        "essay": c.essay, "duration_sec": c.duration_sec, "min_words": content.MIN_WORDS[c.task],
        "bands": c.bands_json, "report": c.report_json, "checked_at": c.checked_at,
        "can_retry": c.status == "failed" or stuck,
    }  # fmt: skip


@router.post("/checks/{check_id}/retry")
def retry(check_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    """Перезапуск неудачной или зависшей проверки. Неудачная не считалась в лимите — снова проверяем лимит."""
    c = _own(db, user, check_id)
    stuck = c.status in ("queued", "checking") and utcnow() - _aware(c.created_at) > STUCK_AFTER
    if c.status != "failed" and not stuck:
        raise HTTPException(409, "not_retryable")
    ratelimit.enforce(f"writing:{user.id}", 10, 3600)
    if c.status == "failed":
        _enforce_quota(db, user)
    c.status, c.error = "queued", None
    db.commit()
    _enqueue(c)
    return {"id": c.id, "status": c.status}
