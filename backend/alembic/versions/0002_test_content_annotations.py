"""Add annotation_tags and notes to test_content.

Revision ID: 0002_test_content_annotations
Revises: 0001_initial_schema
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_test_content_annotations"
down_revision: Union[str, Sequence[str], None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("test_content", sa.Column("annotation_tags", sa.JSON(), nullable=True))
    op.add_column("test_content", sa.Column("notes", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("test_content", "notes")
    op.drop_column("test_content", "annotation_tags")
