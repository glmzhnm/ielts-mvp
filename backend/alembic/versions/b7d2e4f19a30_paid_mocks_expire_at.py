"""users.paid_mocks_expire_at: срок действия платных моков

Revision ID: b7d2e4f19a30
Revises: ecc55ab72866
Create Date: 2026-10-21 15:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b7d2e4f19a30"
down_revision: str | Sequence[str] | None = "ecc55ab72866"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # nullable: у уже купленных моков срока нет (бессрочно), срок ставит следующая покупка
    op.add_column("users", sa.Column("paid_mocks_expire_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "paid_mocks_expire_at")
