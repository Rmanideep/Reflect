import uuid

from sqlalchemy import Boolean, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Evaluation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Evaluation run produced by the Evaluation Engine for a completed session."""

    __tablename__ = "evaluations"
    __table_args__ = (
        Index("ix_evaluations_user_session", "user_id", "session_id"),
        Index("ix_evaluations_user_created", "user_id", "created_at"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)

    # AI & prompt reproducibility metadata
    model_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model_identifier: Mapped[str | None] = mapped_column(String(128), nullable=True)
    model_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    prompt_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    schema_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    processing_time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    evidence_items: Mapped[list["EvidenceItem"]] = relationship(
        back_populates="evaluation",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    report: Mapped["Report | None"] = relationship(
        back_populates="evaluation",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class EvidenceItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Source-linked evidence separating observation, interpretation, and uncertainty."""

    __tablename__ = "evidence_items"
    __table_args__ = (
        Index("ix_evidence_items_evaluation_id", "evaluation_id"),
        Index("ix_evidence_items_response_id", "response_id"),
    )

    evaluation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("evaluations.id", ondelete="CASCADE"),
        nullable=False,
    )
    response_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("candidate_responses.id", ondelete="CASCADE"),
        nullable=False,
    )
    quoted_text: Mapped[str] = mapped_column(Text, nullable=False)
    observation: Mapped[str] = mapped_column(Text, nullable=False)
    interpretation: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommendation: Mapped[str | None] = mapped_column(Text, nullable=True)
    potential_dimension: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence_label: Mapped[str] = mapped_column(String(32), default="uncertain", nullable=False)
    alternative_interpretation: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_insufficient_evidence: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    evaluation: Mapped["Evaluation"] = relationship(back_populates="evidence_items")


class Report(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate-facing structured reflection report."""

    __tablename__ = "reports"
    __table_args__ = (
        Index("ix_reports_user_id", "user_id"),
        Index("ix_reports_user_created", "user_id", "created_at"),
    )

    evaluation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("evaluations.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    limitations: Mapped[str] = mapped_column(Text, nullable=False)
    reflection_prompts: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    # Booklet highlights, OLQ breakdown, narrative and cross-test checks shown on the report.
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    evaluation: Mapped["Evaluation"] = relationship(back_populates="report")


class EvaluatorCheckpoint(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Temporary per-test LLM output checkpoint so interrupted batteries resume without re-billing.

    Keyed uniquely by (user_id, session_id, responses_hash, use_ai). Deleted automatically
    once the final Evaluation + Report commit cleanly so zero extra space is kept.
    """

    __tablename__ = "evaluator_checkpoints"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "session_id",
            "responses_hash",
            "use_ai",
            name="uq_evaluator_checkpoints_key",
        ),
        Index("ix_evaluator_checkpoints_user_session", "user_id", "session_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    session_id: Mapped[uuid.UUID] = mapped_column(nullable=False)
    test_type: Mapped[str] = mapped_column(String(16), nullable=False)
    responses_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    use_ai: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    output_json: Mapped[dict] = mapped_column(JSON, nullable=False)


class AiTraceEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One compact AI/OCR call record for admin debugging. Candidate answers are never stored."""

    __tablename__ = "ai_trace_events"
    __table_args__ = (
        Index("ix_ai_trace_events_created", "created_at"),
        Index("ix_ai_trace_events_user_created", "user_id", "created_at"),
        Index("ix_ai_trace_events_stage_status", "stage", "status"),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    request_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    prompt_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)
