from datetime import datetime

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.evaluation_battery import EvaluationBatteryProgress
from app.database.models.identity import User

router = APIRouter(prefix="/api/v1/evaluations/battery", tags=["Evaluation Engine"])

_ACTIVE_ROUTE_KEY = "reflect_eval_active_route"


class BatteryProgressUpsert(BaseModel):
    timed: bool = True
    entries: dict[str, str] = Field(default_factory=dict)


class BatteryProgressOut(BaseModel):
    timed: bool
    entries: dict[str, str]
    active_route: str | None
    updated_at: datetime


def _to_out(row: EvaluationBatteryProgress) -> BatteryProgressOut:
    entries = {k: v for k, v in (row.entries or {}).items() if isinstance(k, str) and isinstance(v, str)}
    return BatteryProgressOut(
        timed=bool(row.timed),
        entries=entries,
        active_route=entries.get(_ACTIVE_ROUTE_KEY),
        updated_at=row.updated_at,
    )


@router.get("/progress", response_model=BatteryProgressOut | None)
def get_battery_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatteryProgressOut | None:
    row = db.scalar(
        select(EvaluationBatteryProgress).where(
            EvaluationBatteryProgress.user_id == current_user.id,
            EvaluationBatteryProgress.status == "in_progress",
        )
    )
    if row is None or not row.entries:
        return None
    return _to_out(row)


@router.put("/progress", response_model=BatteryProgressOut)
def upsert_battery_progress(
    payload: BatteryProgressUpsert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatteryProgressOut:
    row = db.scalar(
        select(EvaluationBatteryProgress).where(EvaluationBatteryProgress.user_id == current_user.id)
    )
    cleaned = {
        k: v
        for k, v in payload.entries.items()
        if isinstance(k, str) and isinstance(v, str) and k.startswith("reflect_")
    }
    if row is None:
        row = EvaluationBatteryProgress(
            user_id=current_user.id,
            status="in_progress",
            timed=payload.timed,
            entries=cleaned,
        )
        db.add(row)
    else:
        row.status = "in_progress"
        row.timed = payload.timed
        row.entries = cleaned
    db.commit()
    db.refresh(row)
    return _to_out(row)


@router.delete("/progress", status_code=status.HTTP_204_NO_CONTENT)
def abandon_battery_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Explicit 'End Evaluation' — clears saved progress; never uses evaluation credits."""
    row = db.scalar(
        select(EvaluationBatteryProgress).where(EvaluationBatteryProgress.user_id == current_user.id)
    )
    if row is not None:
        row.status = "abandoned"
        row.entries = {}
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)