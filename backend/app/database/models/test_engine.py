from datetime import datetime
import uuid

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class TestType(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Supported psychology test types (TAT, WAT, SRT, SDT)."""

    __tablename__ = "test_types"

    code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class TestContent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Test stimuli stored in database rather than hardcoded in app code."""

    __tablename__ = "test_content"
    __table_args__ = (
        Index("ix_test_content_test_type_active", "test_type_id", "is_active"),
    )

    test_type_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_types.id", ondelete="RESTRICT"),
        nullable=False,
    )
    prompt_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    set_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    default_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    annotation_tags: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class TestSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A candidate's test-taking session managed by the Test Engine."""

    __tablename__ = "test_sessions"
    __table_args__ = (
        Index("ix_test_sessions_user_status", "user_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    test_type_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_types.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    mode: Mapped[str] = mapped_column(String(32), default="practice", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="in_progress", nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list["TestSessionItem"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class TestSessionItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Ordered stimulus item assigned to a specific test session."""

    __tablename__ = "test_session_items"
    __table_args__ = (
        UniqueConstraint("session_id", "sequence_order", name="uq_session_item_order"),
        Index("ix_test_session_items_session_id", "session_id"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    content_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_content.id", ondelete="RESTRICT"),
        nullable=False,
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    presented_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    session: Mapped["TestSession"] = relationship(back_populates="items")
    response: Mapped["CandidateResponse | None"] = relationship(
        back_populates="session_item",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class CandidateResponse(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate's written response linked to its original stimulus item."""

    __tablename__ = "candidate_responses"
    __table_args__ = (
        Index("ix_candidate_responses_user_session", "user_id", "session_id"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    session_item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("test_session_items.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    response_text: Mapped[str] = mapped_column(Text, nullable=False)
    response_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    session_item: Mapped["TestSessionItem"] = relationship(back_populates="response")
