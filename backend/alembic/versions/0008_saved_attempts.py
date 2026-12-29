"""Add saved_attempts table to persist PPDT and PIQ-based interview attempts.

Revision ID: 0008_saved_attempts
Revises: 0007_oir_attempts
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa

revision = "0008_saved_attempts"
down_revision = "0007_oir_attempts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "saved_attempts",
        sa.Column("id", sa.UUID(), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("summary", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_saved_attempts_user_id", "saved_attempts", ["user_id"])
    op.create_index("ix_saved_attempts_user_kind", "saved_attempts", ["user_id", "kind"])


def downgrade() -> None:
    op.drop_index("ix_saved_attempts_user_kind", table_name="saved_attempts")
    op.drop_index("ix_saved_attempts_user_id", table_name="saved_attempts")
    op.drop_table("saved_attempts")
