"""Точка входа FastAPI. Все роуты под префиксом /api, чтобы nginx/Next.js просто проксировали /api."""

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import text

from app.api import admin, auth, internal, me, mic_test, mocks, payments, reports
from app.config import get_settings
from app.db import session_factory
from app.mock import flow
from app.mock.followup import generate_followup
from app.services import storage
from app.worker import enqueue_scoring

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # S3 в docker может подняться позже backend — несколько попыток создать бакет
    if settings.app_env != "test":
        for attempt in range(15):
            try:
                storage.ensure_bucket()
                break
            except Exception as e:  # noqa: BLE001
                log.warning("S3 not ready (%s), retry %s", e.__class__.__name__, attempt)
                time.sleep(2)
    yield


app = FastAPI(
    title="IELTS Speaking Examiner API",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)
app.include_router(mic_test.router)
app.include_router(auth.router)
app.include_router(me.router)
app.include_router(mocks.router)
app.include_router(reports.router)
app.include_router(admin.router)
app.include_router(internal.router)
app.include_router(payments.router)

# Когда мок завершён — ставим оценку в очередь RQ
flow.on_submitted = enqueue_scoring
# Follow-up вопросы в Part 3 (с фолбэком на банк вопросов при ошибке/таймауте)
flow.followup_generator = generate_followup


@app.get("/api/health")
def health() -> dict:
    """Healthcheck: сам процесс жив + доступность БД. Redis/S3 смотрим, но не валим ответ."""
    result: dict = {"status": "ok", "env": settings.app_env}
    try:
        with session_factory() as db:
            db.execute(text("select 1"))
        result["db"] = "ok"
    except Exception as e:  # noqa: BLE001 — healthcheck должен ответить в любом случае
        result["db"] = f"error: {e.__class__.__name__}"
        result["status"] = "degraded"
    return result
