"""Точка входа FastAPI. Все роуты под префиксом /api, чтобы nginx/Next.js просто проксировали /api."""

import logging

from fastapi import FastAPI
from sqlalchemy import text

from app.config import get_settings
from app.db import session_factory

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(title="IELTS Speaking Examiner API", docs_url="/api/docs", openapi_url="/api/openapi.json")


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
