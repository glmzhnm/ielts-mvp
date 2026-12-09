"""Удаление аккаунта по запросу пользователя.

Удаляем всё личное: записи голоса в S3, моки с расшифровками и отчётами, результаты практики, Writing, словарь,
реальные результаты. Строку users не удаляем, а обезличиваем: на неё ссылаются заказы, которые нужны для учёта
оплат. Себестоимость (usage_events) остаётся, но без привязки к моку.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Answer,
    HumanRating,
    MockSession,
    Order,
    PracticeAttempt,
    RealExamResult,
    Score,
    UsageEvent,
    User,
    UserWord,
    WritingCheck,
)
from app.services import storage

log = logging.getLogger(__name__)

# Мок, который сейчас оценивает воркер, удалять нельзя: воркер допишет в удалённые строки.
# Зависшую оценку (воркер упал) через это время уже не ждём.
SCORING_GRACE = timedelta(minutes=30)


class ScoringInProgress(Exception):
    pass


def _delete_audio(session_ids: list[str]) -> int:
    """Все объекты под answers/<id>/ — так не потеряем файлы, на которые уже нет ссылки в answers."""
    if not session_ids:
        return 0
    c, bucket, n = storage.internal_client(), get_settings().s3_bucket, 0
    for sid in session_ids:
        for page in c.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=f"answers/{sid}/"):
            keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if keys:
                c.delete_objects(Bucket=bucket, Delete={"Objects": keys, "Quiet": True})
                n += len(keys)
    return n


def delete_account(db: Session, user: User) -> dict:
    """Сначала аудио (если S3 недоступен — падаем, в БД ничего не тронуто и можно повторить), потом БД одной
    транзакцией."""
    user = db.merge(user)
    sessions = list(db.scalars(select(MockSession).where(MockSession.user_id == user.id)))
    busy_since = datetime.now(UTC) - SCORING_GRACE
    for s in sessions:
        finished = s.finished_at and s.finished_at.replace(tzinfo=s.finished_at.tzinfo or UTC)
        if s.status in ("submitted", "scoring") and finished and finished > busy_since:
            raise ScoringInProgress
    ids = [s.id for s in sessions]
    files = _delete_audio(ids)

    if ids:
        db.execute(update(UsageEvent).where(UsageEvent.session_id.in_(ids)).values(session_id=None))
        for model in (HumanRating, Score, Answer):
            db.execute(delete(model).where(model.session_id.in_(ids)))
        db.execute(delete(MockSession).where(MockSession.id.in_(ids)))
    for model in (PracticeAttempt, WritingCheck, UserWord, RealExamResult):
        db.execute(delete(model).where(model.user_id == user.id))
    # Заказы остаются (учёт оплат), но без контакта из формы
    db.execute(update(Order).where(Order.user_id == user.id).values(contact=None))

    user.email = user.name = user.password_hash = None
    user.telegram_id = None
    user.telegram_username = None
    user.free_mocks_left = user.paid_mocks_left = 0
    user.paid_mocks_expire_at = None
    user.consent_recordings, user.consent_at = False, None
    user.deleted_at = datetime.now(UTC)
    db.commit()
    log.info("account %s deleted: %d mocks, %d audio files", user.id, len(ids), files)
    return {"mocks": len(ids), "files": files}
