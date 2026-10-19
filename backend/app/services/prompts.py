"""Загрузка промптов из папки prompts/. Подстановка переменных — $name (string.Template),
чтобы фигурные скобки JSON в тексте промпта не мешали."""

from string import Template

from app.config import get_settings


def load(name: str, **vars: str) -> str:
    text = (get_settings().prompts_dir / f"{name}.md").read_text(encoding="utf-8")
    return Template(text).safe_substitute(**vars)


def descriptors() -> str:
    return load("descriptors")
