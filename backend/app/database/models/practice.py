from datetime import datetime
import uuid

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ProPass(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A paid 30-day Pro pass: practice analysis, test dashboards and monthly full evaluations."""

    __tablename__ = "pro_passes"
    __table_args__ = (Index("ix_pro_passes_user_status", "user_id", "status"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    razorpay_order_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="created", nullable=False)
    is_sandbox: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set when paid. A renewal bought during an active pass starts when that pass ends.
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    full_evaluations_included: Mapped[int] = mapped_column(Integer, default=3, nullable=False)


class EvaluationRun(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One full evaluation request, however many per-test Report rows it produced."""

    __tablename__ = "evaluation_runs"
    __table_args__ = (Index("ix_evaluation_runs_user_id", "user_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # "pro", "free" or "paid": which allowance paid for this run.
    funded_by: Mapped[str] = mapped_column(String(16), nullable=False)
    pro_pass_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("pro_passes.id", ondelete="SET NULL"),
        nullable=True,
    )
    report_ids: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    # Inference cost telemetry for admin margin analysis (one row = one paid full evaluation).
    use_ai: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    total_input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    llm_call_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    primary_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    estimated_cost_usd_micros: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    usage_detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class EvaluationRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One distinct full-evaluation request, so repeated clicks reuse it instead of paying again."""

    __tablename__ = "evaluation_requests"
    __table_args__ = (UniqueConstraint("user_id", "fingerprint", name="uq_evaluation_requests_user_fp"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # Hash of the session ids and any uploaded booklet/OCR answers.
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    # "pending", "completed" or "failed"
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    report_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Allowance ("pro" / "free" / "paid") held by this request while it is pending.
    funded_by: Mapped[str | None] = mapped_column(String(16), nullable=True)


class PracticeSessionSet(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Which fixed practice set a practice session was built from."""

    __tablename__ = "practice_session_sets"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_sessions.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    test_type: Mapped[str] = mapped_column(String(8), nullable=False)
    gender: Mapped[str | None] = mapped_column(String(16), nullable=True)
    set_number: Mapped[int] = mapped_column(Integer, nullable=False)


class PracticeAnalysis(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Pro analysis of one practice set: highlights, flags, OLQ recurrence and improvements."""

    __tablename__ = "practice_analyses"
    __table_args__ = (Index("ix_practice_analyses_user_test", "user_id", "test_type"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    test_type: Mapped[str] = mapped_column(String(8), nullable=False)
    set_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # "pending", "completed" or "failed"
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
