"""Add evaluator_checkpoints table for resumable, zero-rebill LLM battery evaluations.

Revision ID: 0009_evaluator_checkpoints
Revises: 0008_saved_attempts
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa

revision = "0009_evaluator_checkpoints"
down_revision = "0008_saved_attempts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "evaluator_checkpoints",
        sa.Column("id", sa.UUID(), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("test_type", sa.String(length=16), nullable=False),
        sa.Column("responses_hash", sa.String(length=64), nullable=False),
        sa.Column("use_ai", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("output_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "user_id",
            "session_id",
            "responses_hash",
            "use_ai",
            name="uq_evaluator_checkpoints_key",
        ),
    )
    op.create_index(
        "ix_evaluator_checkpoints_user_session",
        "evaluator_checkpoints",
        ["user_id", "session_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_evaluator_checkpoints_user_session", table_name="evaluator_checkpoints")
    op.drop_table("evaluator_checkpoints")
