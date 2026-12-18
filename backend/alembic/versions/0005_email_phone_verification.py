"""Add email verification, Indian phone OTP, and free-report phone claims.

Revision ID: 0005_email_phone_verification
Revises: 0004_profile_attempt_status
Create Date: 2026-12-18
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_email_phone_verification"
down_revision: Union[str, Sequence[str], None] = "0004_profile_attempt_status"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_canonical", sa.String(length=320), nullable=True))
    op.add_column(
        "users",
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column("users", sa.Column("email_verify_code_hash", sa.String(length=64), nullable=True))
    op.add_column("users", sa.Column("email_verify_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("phone_e164", sa.String(length=16), nullable=True))
    op.add_column("users", sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_users_email_canonical", "users", ["email_canonical"], unique=True)
    op.create_index("ix_users_phone_e164", "users", ["phone_e164"], unique=True)

    op.create_table(
        "free_report_phones",
        sa.Column("phone_e164", sa.String(length=16), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_free_report_phones_user_id_users"), ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_free_report_phones")),
    )
    op.create_index(op.f("ix_free_report_phones_phone_e164"), "free_report_phones", ["phone_e164"], unique=True)
    op.create_index(op.f("ix_free_report_phones_user_id"), "free_report_phones", ["user_id"], unique=False)

    op.create_table(
        "phone_otp_challenges",
        sa.Column("phone_e164", sa.String(length=16), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("send_count", sa.Integer(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_phone_otp_challenges_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_phone_otp_challenges")),
    )
    op.create_index(op.f("ix_phone_otp_challenges_phone_e164"), "phone_otp_challenges", ["phone_e164"], unique=True)
    op.create_index(op.f("ix_phone_otp_challenges_user_id"), "phone_otp_challenges", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_phone_otp_challenges_user_id"), table_name="phone_otp_challenges")
    op.drop_index(op.f("ix_phone_otp_challenges_phone_e164"), table_name="phone_otp_challenges")
    op.drop_table("phone_otp_challenges")
    op.drop_index(op.f("ix_free_report_phones_user_id"), table_name="free_report_phones")
    op.drop_index(op.f("ix_free_report_phones_phone_e164"), table_name="free_report_phones")
    op.drop_table("free_report_phones")
    op.drop_index("ix_users_phone_e164", table_name="users")
    op.drop_index("ix_users_email_canonical", table_name="users")
    op.drop_column("users", "phone_verified_at")
    op.drop_column("users", "phone_e164")
    op.drop_column("users", "email_verify_expires_at")
    op.drop_column("users", "email_verify_code_hash")
    op.drop_column("users", "email_verified")
    op.drop_column("users", "email_canonical")
