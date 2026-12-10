"""users: напоминания о неиспользованных платных моках

Revision ID: d9f3b6a2e7c4
Revises: c4e8a2f6d1b9
Create Date: 2026-12-10 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "d9f3b6a2e7c4"
down_revision: str | Sequence[str] | None = "c4e8a2f6d1b9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("mock_reminders_sent", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("last_mock_reminder_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "users", sa.Column("reminders_opt_out", sa.Boolean(), nullable=False, server_default=sa.false())
    )


def downgrade() -> None:
    op.drop_column("users", "reminders_opt_out")
    op.drop_column("users", "last_mock_reminder_at")
    op.drop_column("users", "mock_reminders_sent")
