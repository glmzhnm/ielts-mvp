"""users.deleted_at: удаление аккаунта пользователем

Revision ID: c4e8a2f6d1b9
Revises: b8d2f5a7c3e1
Create Date: 2026-12-09 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c4e8a2f6d1b9"
down_revision: str | Sequence[str] | None = "b8d2f5a7c3e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "deleted_at")
