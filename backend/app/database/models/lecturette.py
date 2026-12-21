import uuid

from sqlalchemy import ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class LecturetteAttempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Saved SSB GTO Lecturette practice attempt (transcript, notes, timing, Pro AI analysis)."""

    __tablename__ = "lecturette_attempts"
    __table_args__ = (
        Index("ix_lecturette_attempts_user_id", "user_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    card_id: Mapped[str] = mapped_column(String(32), nullable=False)
    topic_title: Mapped[str] = mapped_column(String(200), nullable=False)
    topic_level: Mapped[str] = mapped_column(String(64), nullable=False)
    prep_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    speech_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    speech_metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    ai_analysis: Mapped[dict | None] = mapped_column(JSON, nullable=True)
