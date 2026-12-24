"""Add lecturette assessment pipeline columns and transcript cache table.

Revision ID: 0006_lecturette_assessment
Revises: 0005_evaluation_run_usage
Create Date: 2026-12-24
"""

from alembic import op
import sqlalchemy as sa

revision = "0006_lecturette_assessment"
down_revision = "0005_evaluation_run_usage"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("lecturette_attempts") as batch_op:
        batch_op.add_column(sa.Column("audio_hash", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("audio_path", sa.String(length=512), nullable=True))
        batch_op.add_column(sa.Column("audio_mime", sa.String(length=64), nullable=True))
        batch_op.add_column(
            sa.Column("status", sa.String(length=32), server_default="uploaded", nullable=False)
        )
        batch_op.add_column(sa.Column("error_message", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("rubric_version", sa.String(length=16), nullable=True))
        batch_op.add_column(sa.Column("overall_score", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("category_scores", sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column("assessment_result", sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column("transcription_model", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("assessment_model", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("processing_time_ms", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("input_tokens", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("output_tokens", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("estimated_cost_usd", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("actual_cost_usd", sa.Float(), nullable=True))
        batch_op.create_index("ix_lecturette_attempts_audio_hash", ["audio_hash"])
        batch_op.create_index("ix_lecturette_attempts_status", ["status"])

    op.create_table(
        "lecturette_transcript_cache",
        sa.Column("id", sa.UUID(), primary_key=True, nullable=False),
        sa.Column("audio_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("model", sa.String(length=128), nullable=False),
        sa.Column("transcript_text", sa.Text(), nullable=False),
        sa.Column("language", sa.String(length=32), nullable=True),
        sa.Column("segments", sa.JSON(), nullable=True),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_lecturette_transcript_cache_audio_hash",
        "lecturette_transcript_cache",
        ["audio_hash"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_lecturette_transcript_cache_audio_hash", table_name="lecturette_transcript_cache")
    op.drop_table("lecturette_transcript_cache")
    with op.batch_alter_table("lecturette_attempts") as batch_op:
        batch_op.drop_index("ix_lecturette_attempts_status")
        batch_op.drop_index("ix_lecturette_attempts_audio_hash")
        for col in (
            "actual_cost_usd",
            "estimated_cost_usd",
            "output_tokens",
            "input_tokens",
            "processing_time_ms",
            "assessment_model",
            "transcription_model",
            "assessment_result",
            "category_scores",
            "overall_score",
            "rubric_version",
            "error_message",
            "status",
            "audio_mime",
            "audio_path",
            "audio_hash",
        ):
            batch_op.drop_column(col)
