"""Sentry: ошибки backend и воркера. Включается, только если задан SENTRY_DSN."""

import logging

from app.config import get_settings

log = logging.getLogger(__name__)


def init_sentry(component: str) -> None:
    s = get_settings()
    if not s.sentry_dsn:
        return
    import sentry_sdk

    sentry_sdk.init(
        dsn=s.sentry_dsn,
        environment=s.app_env,
        server_name=component,
        traces_sample_rate=0.0,  # только ошибки, без трейсинга производительности — дешевле
        send_default_pii=False,  # не отправляем email/IP пользователей
    )
    log.info("sentry enabled for %s", component)
