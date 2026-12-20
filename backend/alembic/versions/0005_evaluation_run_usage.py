"""evaluation run usage telemetry

Revision ID: 0005_evaluation_run_usage
Revises: 0004_profile_attempt_status
Create Date: 2025-12-20

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005_evaluation_run_usage"
down_revision: Union[str, None] = "0004_profile_attempt_status"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "evaluation_runs",
        sa.Column("use_ai", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "evaluation_runs",
        sa.Column("total_input_tokens", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "evaluation_runs",
        sa.Column("total_output_tokens", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "evaluation_runs",
        sa.Column("llm_call_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "evaluation_runs",
        sa.Column("primary_model", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "evaluation_runs",
        sa.Column("estimated_cost_usd_micros", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("evaluation_runs", sa.Column("usage_detail", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("evaluation_runs", "usage_detail")
    op.drop_column("evaluation_runs", "estimated_cost_usd_micros")
    op.drop_column("evaluation_runs", "primary_model")
    op.drop_column("evaluation_runs", "llm_call_count")
    op.drop_column("evaluation_runs", "total_output_tokens")
    op.drop_column("evaluation_runs", "total_input_tokens")
    op.drop_column("evaluation_runs", "use_ai")