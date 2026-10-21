"""Общие фикстуры. Тесты идут на SQLite в памяти, чтобы не требовать Postgres."""

import os

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("SECRET_KEY", "test-secret")

import pytest
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from app import db as db_module


@pytest.fixture()
def engine():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    db_module.set_engine(eng)
    db_module.Base.metadata.create_all(eng)
    yield eng
    db_module.Base.metadata.drop_all(eng)


@pytest.fixture()
def client(engine):
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset_ratelimit():
    from app.services import ratelimit

    ratelimit.reset_memory()


BOT_TOKEN = "123456:TEST"


@pytest.fixture()
def settings(monkeypatch):
    """Настройки с тестовыми значениями; можно менять поля в тесте."""
    from app.config import get_settings

    s = get_settings()
    monkeypatch.setattr(s, "telegram_bot_token", BOT_TOKEN)
    monkeypatch.setattr(s, "app_base_url", "http://test")
    monkeypatch.setattr(s, "free_mocks", 0)
    monkeypatch.setattr(s, "smtp_host", "")
    return s


@pytest.fixture()
def db(engine):
    from app.db import session_factory

    with session_factory() as s:
        yield s


@pytest.fixture()
def make_user(db):
    from app.models import User

    def _make(**kw):
        defaults = {"free_mocks_left": 1, "paid_mocks_left": 0, "consent_recordings": True}
        u = User(**{**defaults, **kw})
        db.add(u)
        db.commit()
        return u

    return _make


@pytest.fixture()
def auth_header():
    from app.services import tokens

    def _h(user):
        return {"Authorization": f"Bearer {tokens.sign('session', {'uid': user.id}, 3600)}"}

    return _h
