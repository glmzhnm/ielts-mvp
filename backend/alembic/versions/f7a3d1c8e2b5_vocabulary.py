"""vocab_words + user_words: словарь IELTS и личная колода с интервальным повторением

Revision ID: f7a3d1c8e2b5
Revises: e5b2c7d9a1f4
Create Date: 2026-12-02 20:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f7a3d1c8e2b5"
down_revision: str | Sequence[str] | None = "e5b2c7d9a1f4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "vocab_words",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(150), nullable=False, unique=True),
        sa.Column("topic", sa.String(50), nullable=False, index=True),
        sa.Column("word", sa.String(200), nullable=False),
        sa.Column("pos", sa.String(30), nullable=False),
        sa.Column("level", sa.String(5), nullable=False),
        sa.Column("definition", sa.Text(), nullable=False),
        sa.Column("example", sa.Text(), nullable=False),
        sa.Column("ru", sa.String(300), nullable=False),
        sa.Column("kk", sa.String(300), nullable=False),
        sa.Column("sort", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "user_words",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("word_id", sa.Integer(), sa.ForeignKey("vocab_words.id"), nullable=False),
        sa.Column("reps", sa.Integer(), nullable=False),
        sa.Column("lapses", sa.Integer(), nullable=False),
        sa.Column("ease", sa.Float(), nullable=False),
        sa.Column("interval_days", sa.Float(), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False, index=True),
        sa.Column("last_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "word_id"),
    )


def downgrade() -> None:
    op.drop_table("user_words")
    op.drop_table("vocab_words")
