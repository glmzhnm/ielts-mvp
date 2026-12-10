"""Точка входа FastAPI. Все роуты под префиксом /api, чтобы nginx/Next.js просто проксировали /api."""

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import text

from app.api import admin, auth, internal, me, mic_test, mocks, payments, practice, reports, vocab, writing
from app.api import reminders as reminders_api
from app.config import get_settings
from app.db import session_factory
from app.mock import flow
from app.mock.followup import generate_followup
from app.observability import init_sentry
from app.services import reminders, retention, storage
from app.worker import enqueue_scoring, enqueue_writing

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

log = logging.getLogger(__name__)


def check_prod_config() -> None:
    """В проде не стартуем с небезопасными настройками из примера."""
    if not settings.is_prod:
        return
    problems = []
    if (
        settings.secret_key in ("", "dev-secret-change-me", "change-me-to-a-long-random-string")
        or len(settings.secret_key) < 32
    ):
        problems.append("SECRET_KEY must be a random string of 32+ chars")
    if settings.admin_password in ("change-me-admin",) or 0 < len(settings.admin_password) < 12:
        problems.append("ADMIN_PASSWORD is weak (12+ chars) or default")
    if not settings.app_base_url.startswith("https://"):
        problems.append("APP_BASE_URL must be https in prod")
    if problems:
        raise RuntimeError("Unsafe prod config: " + "; ".join(problems))


check_prod_config()
init_sentry("backend")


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
        retention.start_daily()
        reminders.start_hourly()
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
app.include_router(vocab.router)
app.include_router(practice.router)
app.include_router(writing.router)
app.include_router(reminders_api.router)

# Когда мок завершён — ставим оценку в очередь RQ
flow.on_submitted = enqueue_scoring
# Сданный ответ Writing — на AI-проверку в ту же очередь
writing.on_submitted = enqueue_writing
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
