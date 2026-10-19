"""Выбор провайдера: auto = реальный, если задан ключ, иначе мок. В prod мок запрещён."""

import logging

from app.config import get_settings

log = logging.getLogger(__name__)


class ProviderConfigError(RuntimeError):
    pass


def resolve(kind: str, setting: str, real: str, has_key: bool) -> str:
    """Возвращает имя провайдера: real | mock (или none для произношения)."""
    s = get_settings()
    choice = setting if setting != "auto" else (real if has_key else "mock")
    if choice == real and not has_key:
        raise ProviderConfigError(f"{kind}: provider {real} selected but API key is empty")
    if choice == "mock" and s.is_prod:
        raise ProviderConfigError(f"{kind}: mock provider is not allowed in prod — set the API key")
    return choice
