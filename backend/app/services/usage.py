"""Запись себестоимости: одна строка usage_events на вызов платного API.

Пишем в отдельной короткой транзакции, чтобы учёт не зависел от судьбы основной транзакции
(например, если оценка мока упала после вызова LLM — деньги всё равно потрачены).
"""

import logging

from app.db import session_factory
from app.models import UsageEvent

log = logging.getLogger(__name__)


def record(
    *,
    provider: str,
    operation: str,
    session_id: str | None = None,
    model: str | None = None,
    input_tokens: int = 0,
    output_tokens: int = 0,
    audio_sec: float = 0,
    characters: int = 0,
    cost_usd: float = 0,
) -> None:
    if provider == "mock":
        return  # моки бесплатны, не засоряем статистику
    try:
        with session_factory() as db:
            db.add(
                UsageEvent(
                    session_id=session_id,
                    provider=provider,
                    operation=operation,
                    model=model,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    audio_sec=audio_sec,
                    characters=characters,
                    cost_usd=round(cost_usd, 6),
                )
            )
            db.commit()
    except Exception:  # noqa: BLE001 — учёт не должен ронять основной сценарий
        log.exception("failed to record usage")
