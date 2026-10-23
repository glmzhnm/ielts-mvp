"""users.password_hash: регистрация и вход по email + паролю

Revision ID: d4f1a9c2b6e8
Revises: c3a8e51d7f02
Create Date: 2026-10-23 19:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "d4f1a9c2b6e8"
down_revision: str | Sequence[str] | None = "c3a8e51d7f02"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # у существующих пользователей пароля нет — зададут через «Забыли пароль?»
    op.add_column("users", sa.Column("password_hash", sa.String(200), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "password_hash")
