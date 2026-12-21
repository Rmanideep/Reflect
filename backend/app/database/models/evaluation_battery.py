import uuid

from sqlalchemy import JSON, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class EvaluationBatteryProgress(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Server copy of an in-progress full evaluation (2.5 hr battery + OCR review).

    Survives browser refresh, tab close, and device switches. Cleared only when the
    candidate explicitly ends the evaluation (no credit) or after a successful report submit.
    """

    __tablename__ = "evaluation_battery_progress"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_evaluation_battery_progress_user"),
        Index("ix_evaluation_battery_progress_status", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(32), default="in_progress", nullable=False)
    timed: Mapped[bool] = mapped_column(default=True, nullable=False)
    # Mirror of client localStorage keys (reflect_eval_*, reflect_active_test_*_evaluation_*).
    entries: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)