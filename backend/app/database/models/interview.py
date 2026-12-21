import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class InterviewAnswer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate's saved answer and self-check rubric state for an interview lesson question."""

    __tablename__ = "interview_answers"
    __table_args__ = (
        UniqueConstraint("user_id", "question_id", name="uq_interview_answers_user_question"),
        Index("ix_interview_answers_user_lesson", "user_id", "lesson_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    lesson_id: Mapped[str] = mapped_column(String(64), nullable=False)
    question_id: Mapped[str] = mapped_column(String(64), nullable=False)
    answer_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    checklist_state: Mapped[list[bool] | None] = mapped_column(JSON, nullable=True)
    ai_analysis: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class InterviewLessonProgress(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Completion record and XP awarded for an interview course lesson."""

    __tablename__ = "interview_lesson_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "lesson_id", name="uq_interview_progress_user_lesson"),
        Index("ix_interview_progress_user_id", "user_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    lesson_id: Mapped[str] = mapped_column(String(64), nullable=False)
    xp_earned: Mapped[int] = mapped_column(Integer, default=25, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )


class InterviewPersonalizedLesson(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Pro-only personalized PIQ interview questionnaire generated from the candidate's PIQ."""

    __tablename__ = "interview_personalized_lessons"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    questions: Mapped[list[dict]] = mapped_column(JSON, default=list, nullable=False)
    piq_snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
