import uuid

from sqlalchemy import Float, ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class LecturetteAttempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Saved SSB GTO Lecturette practice attempt (transcript, audio, metrics, Pro AI assessment)."""

    __tablename__ = "lecturette_attempts"
    __table_args__ = (
        Index("ix_lecturette_attempts_user_id", "user_id"),
        Index("ix_lecturette_attempts_audio_hash", "audio_hash"),
        Index("ix_lecturette_attempts_status", "status"),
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

    # Cost-optimised assessment pipeline fields (nullable/defaulted for backwards compatibility)
    audio_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    audio_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    audio_mime: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="uploaded", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    rubric_version: Mapped[str | None] = mapped_column(String(16), nullable=True)
    overall_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    category_scores: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    assessment_result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    transcription_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    assessment_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    processing_time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    actual_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)


class LecturetteTranscriptCache(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """SHA-256 audio hash cache so identical recordings never incur duplicate STT charges."""

    __tablename__ = "lecturette_transcript_cache"
    __table_args__ = (
        Index("ix_lecturette_transcript_cache_audio_hash", "audio_hash", unique=True),
    )

    audio_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    model: Mapped[str] = mapped_column(String(128), nullable=False)
    transcript_text: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str | None] = mapped_column(String(32), nullable=True)
    segments: Mapped[list | None] = mapped_column(JSON, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
