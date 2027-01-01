"""Add ai_trace_events for evaluation, OCR, and practice call tracing.

Revision ID: 0010_ai_trace_events
Revises: 0009_evaluator_checkpoints
Create Date: 2027-01-01
"""

from alembic import op
import sqlalchemy as sa

revision = "0010_ai_trace_events"
down_revision = "0009_evaluator_checkpoints"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_trace_events",
        sa.Column("id", sa.UUID(), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("request_id", sa.UUID(), nullable=True),
        sa.Column("stage", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=True),
        sa.Column("model", sa.String(length=128), nullable=True),
        sa.Column("prompt_version", sa.String(length=64), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("detail", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_trace_events_created", "ai_trace_events", ["created_at"])
    op.create_index(
        "ix_ai_trace_events_user_created",
        "ai_trace_events",
        ["user_id", "created_at"],
    )
    op.create_index(
        "ix_ai_trace_events_stage_status",
        "ai_trace_events",
        ["stage", "status"],
    )


def downgrade() -> None:
    op.drop_index("ix_ai_trace_events_stage_status", table_name="ai_trace_events")
    op.drop_index("ix_ai_trace_events_user_created", table_name="ai_trace_events")
    op.drop_index("ix_ai_trace_events_created", table_name="ai_trace_events")
    op.drop_table("ai_trace_events")
