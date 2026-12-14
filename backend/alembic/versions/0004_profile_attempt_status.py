"""Add attempt_status (Fresher/Repeater) to candidate_profiles.

Revision ID: 0004_profile_attempt_status
Revises: 0003_profile_gender_and_piq_pdf
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_profile_attempt_status"
down_revision: Union[str, Sequence[str], None] = "0003_profile_gender_and_piq_pdf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "candidate_profiles",
        sa.Column("attempt_status", sa.String(length=32), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("candidate_profiles", "attempt_status")
