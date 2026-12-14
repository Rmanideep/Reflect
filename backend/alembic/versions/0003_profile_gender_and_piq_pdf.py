"""Add gender to candidate_profiles and PDF fields to piq_profiles.

Revision ID: 0003_profile_gender_and_piq_pdf
Revises: 0002_test_content_annotations
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_profile_gender_and_piq_pdf"
down_revision: Union[str, Sequence[str], None] = "0002_test_content_annotations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("candidate_profiles", sa.Column("gender", sa.String(length=32), nullable=True))
    op.add_column("piq_profiles", sa.Column("piq_file_name", sa.String(length=255), nullable=True))
    op.add_column("piq_profiles", sa.Column("piq_file_path", sa.String(length=512), nullable=True))
    op.add_column("piq_profiles", sa.Column("piq_uploaded_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("piq_profiles", "piq_uploaded_at")
    op.drop_column("piq_profiles", "piq_file_path")
    op.drop_column("piq_profiles", "piq_file_name")
    op.drop_column("candidate_profiles", "gender")
