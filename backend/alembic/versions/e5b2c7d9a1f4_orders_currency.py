"""orders.amount + currency: цены в долларах вместо тенге

Revision ID: e5b2c7d9a1f4
Revises: d4f1a9c2b6e8
Create Date: 2026-12-02 18:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e5b2c7d9a1f4"
down_revision: str | Sequence[str] | None = "d4f1a9c2b6e8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Суммы не пересчитываем: старые заказы остаются в тенге, новые — в центах USD
    op.alter_column("orders", "amount_kzt", new_column_name="amount")
    op.add_column("orders", sa.Column("currency", sa.String(3), nullable=False, server_default="KZT"))


def downgrade() -> None:
    op.drop_column("orders", "currency")
    op.alter_column("orders", "amount", new_column_name="amount_kzt")
