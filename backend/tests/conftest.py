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
