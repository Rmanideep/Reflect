import uuid

from sqlalchemy import Float, ForeignKey, Index, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class OirAttempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Saved SSB Stage-1 OIR attempt with complete question & answer snapshot."""

    __tablename__ = "oir_attempts"
    __table_args__ = (
        Index("ix_oir_attempts_user_id", "user_id"),
        Index("ix_oir_attempts_set_number", "set_number"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    set_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    difficulty: Mapped[str] = mapped_column(String(32), nullable=False)

    total: Mapped[int] = mapped_column(Integer, nullable=False)
    correct: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrect: Mapped[int] = mapped_column(Integer, nullable=False)
    unanswered: Mapped[int] = mapped_column(Integer, nullable=False)

    booklet_1_score: Mapped[int] = mapped_column(Integer, nullable=False)
    booklet_1_total: Mapped[int] = mapped_column(Integer, nullable=False)
    booklet_2_score: Mapped[int] = mapped_column(Integer, nullable=False)
    booklet_2_total: Mapped[int] = mapped_column(Integer, nullable=False)

    percentage: Mapped[float] = mapped_column(Float, nullable=False)
    oir_band: Mapped[str] = mapped_column(String(16), nullable=False)
    band_note: Mapped[str] = mapped_column(String(300), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Full snapshot so completed tests remain reviewable even if sets evolve later.
    answers: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    category_breakdown: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    review: Mapped[list] = mapped_column(JSON, default=list, nullable=False)


class SavedAttempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Unified persistent snapshot for PPDT and PIQ-based interview sessions."""

    __tablename__ = "saved_attempts"
    __table_args__ = (
        Index("ix_saved_attempts_user_id", "user_id"),
        Index("ix_saved_attempts_user_kind", "user_id", "kind"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # "ppdt" | "piq_random" | "piq_ciq"
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    summary: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    result: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
