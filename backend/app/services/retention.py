"""Срок хранения записей голоса (политика конфиденциальности, п. 4).

Ответы мока: через AUDIO_RETENTION_DAYS после экзамена удаляем аудио из S3 и обнуляем answers.audio_key.
Расшифровки, баллы и отчёт остаются до удаления аккаунта. Проверка микрофона — через MIC_TEST_RETENTION_HOURS.

Запускается раз в сутки фоном из backend (start_daily); вручную — `python -m app.services.retention`.
"""

import logging
import threading
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import session_factory
from app.models import Answer, MockSession
from app.services import storage

log = logging.getLogger(__name__)

CHECK_EVERY_SEC = 6 * 3600  # как часто процесс проверяет, не пора ли (сама очистка — не чаще раза в сутки)
LOCK_KEY = "retention:daily"


def purge_old_audio(db: Session, now: datetime | None = None) -> dict:
    s = get_settings()
    now = now or datetime.now(UTC)
    out = {"mocks": 0, "files": 0, "mic_test": 0}
    if s.audio_retention_days > 0:
        cutoff = now - timedelta(days=s.audio_retention_days)
        ids = list(
            db.scalars(
                select(MockSession.id)
                .join(Answer, Answer.session_id == MockSession.id)
                .where(Answer.audio_key.is_not(None))
                .where(func.coalesce(MockSession.finished_at, MockSession.started_at) < cutoff)
                .distinct()
            )
        )
        for sid in ids:
            # По одному моку: если S3 упадёт посередине, уже очищенные моки сохранятся в БД
            out["files"] += storage.delete_prefix(f"answers/{sid}/")
            db.execute(update(Answer).where(Answer.session_id == sid).values(audio_key=None))
            db.commit()
        out["mocks"] = len(ids)
    out["mic_test"] = storage.delete_prefix("mic-test/", now - timedelta(hours=s.mic_test_retention_hours))
    if any(out.values()):
        log.info("retention: %s", out)
    return out


def _acquire_daily_lock() -> bool:
    """Один запуск в сутки на все процессы uvicorn. Без Redis — запускаем (очистка идемпотентна)."""
    try:
        import redis

        r = redis.Redis.from_url(get_settings().redis_url, socket_timeout=2)
        return bool(r.set(LOCK_KEY, "1", nx=True, ex=20 * 3600))
    except Exception as e:  # noqa: BLE001
        log.warning("retention: redis unavailable (%s)", e.__class__.__name__)
        return True


def _loop() -> None:
    time.sleep(120)  # дать S3 и БД подняться после старта
    while True:
        try:
            if _acquire_daily_lock():
                with session_factory() as db:
                    purge_old_audio(db)
        except Exception:
            log.exception("retention failed")
        time.sleep(CHECK_EVERY_SEC)


def start_daily() -> None:
    threading.Thread(target=_loop, name="audio-retention", daemon=True).start()


if __name__ == "__main__":
    logging.basicConfig(level="INFO")
    with session_factory() as db:
        print(purge_old_audio(db))
