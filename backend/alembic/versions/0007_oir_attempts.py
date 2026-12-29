"""Add oir_attempts table to persist completed OIR tests, questions, and answers.

Revision ID: 0007_oir_attempts
Revises: 0006_lecturette_assessment
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa

revision = "0007_oir_attempts"
down_revision = "0006_lecturette_assessment"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "oir_attempts",
        sa.Column("id", sa.UUID(), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("set_number", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("difficulty", sa.String(length=32), nullable=False),
        sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("correct", sa.Integer(), nullable=False),
        sa.Column("incorrect", sa.Integer(), nullable=False),
        sa.Column("unanswered", sa.Integer(), nullable=False),
        sa.Column("booklet_1_score", sa.Integer(), nullable=False),
        sa.Column("booklet_1_total", sa.Integer(), nullable=False),
        sa.Column("booklet_2_score", sa.Integer(), nullable=False),
        sa.Column("booklet_2_total", sa.Integer(), nullable=False),
        sa.Column("percentage", sa.Float(), nullable=False),
        sa.Column("oir_band", sa.String(length=16), nullable=False),
        sa.Column("band_note", sa.String(length=300), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("answers", sa.JSON(), nullable=False),
        sa.Column("category_breakdown", sa.JSON(), nullable=False),
        sa.Column("review", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_oir_attempts_user_id", "oir_attempts", ["user_id"])
    op.create_index("ix_oir_attempts_set_number", "oir_attempts", ["set_number"])


def downgrade() -> None:
    op.drop_index("ix_oir_attempts_set_number", table_name="oir_attempts")
    op.drop_index("ix_oir_attempts_user_id", table_name="oir_attempts")
    op.drop_table("oir_attempts")
