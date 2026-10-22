"""users.locale: язык интерфейса (ru/kk/en) — для отчёта, писем и бота

Revision ID: c3a8e51d7f02
Revises: b7d2e4f19a30
Create Date: 2026-10-22 13:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c3a8e51d7f02"
down_revision: str | Sequence[str] | None = "b7d2e4f19a30"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # у существующих пользователей — русский, как было до сих пор
    op.add_column("users", sa.Column("locale", sa.String(5), nullable=False, server_default="ru"))


def downgrade() -> None:
    op.drop_column("users", "locale")
