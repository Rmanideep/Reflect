from collections import Counter
from datetime import datetime, timedelta, timezone
import threading
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.api.routes.billing import is_pro_active
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import CandidateProfile, User
from app.database.models.practice import PracticeAnalysis, PracticeSessionSet
from app.database.models.test_engine import CandidateResponse, TestSession, TestSessionItem
from app.evaluation_engine.practice_analysis import run_practice_analysis
from app.evaluation_engine.practice_pdf import build_practice_pdf
from app.test_engine import service as test_engine_service
from app.test_engine.practice_sets import load_practice_sets
from app.test_engine.schemas import TestCode

router = APIRouter(prefix="/api/v1/practice", tags=["Practice"])

# Two quick clicks must not both pass the "already analysed?" check and pay for two runs.
_ANALYZE_LOCK = threading.Lock()


def _pro_required_detail() -> str:
    settings = get_settings()
    return (
        f"Practice analysis and test dashboards are part of Pro (₹{settings.pro_price_inr} for "
        f"{settings.pro_pass_days} days). Practice itself stays free."
    )


def _require_pro(db: Session, user: User) -> None:
    if not is_pro_active(db, user.id):
        raise HTTPException(status_code=status.HTTP_402_PAYMENT_REQUIRED, detail=_pro_required_detail())


def _profile_or_409(db: Session, user: User) -> CandidateProfile:
    try:
        return test_engine_service.require_complete_profile(db, user.id)
    except test_engine_service.ProfileIncompleteError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
            headers={"X-Missing-Profile-Fields": ",".join(exc.missing_fields)},
        ) from exc


class AnalysisBrief(BaseModel):
    analysis_id: uuid.UUID
    status: str
    created_at: datetime
    set_number: int | None = None
    counts: dict[str, int] = Field(default_factory=dict)
    attempted: int | None = None
    total: int | None = None


class PracticeSetOut(BaseModel):
    number: int
    size: int
    composition: dict[str, int]
    attempts: int
    latest_analysis: AnalysisBrief | None = None


class PracticeSetsOut(BaseModel):
    test_type: TestCode
    gender: str | None
    pro_active: bool
    sets: list[PracticeSetOut]


class AnalyzeRequest(BaseModel):
    answers: dict[int, str] = Field(default_factory=dict)
    use_ai: bool = True


class AnalysisOut(AnalysisBrief):
    session_id: uuid.UUID
    test_type: str
    completed_at: datetime | None = None
    error_message: str | None = None
    result: dict | None = None
    previous: AnalysisBrief | None = None


class DashboardOut(BaseModel):
    test_type: TestCode
    analyses: list[AnalysisBrief]
    totals: dict[str, int]
    olq_totals: list[dict]
    frequent_flags: list[dict]
    improvements: list[str]


def _brief(row: PracticeAnalysis) -> AnalysisBrief:
    result = row.result or {}
    return AnalysisBrief(
        analysis_id=row.id,
        status=row.status,
        created_at=row.created_at,
        set_number=row.set_number,
        counts=result.get("counts") or {},
        attempted=result.get("attempted"),
        total=result.get("total"),
    )


def _full(row: PracticeAnalysis, previous: PracticeAnalysis | None = None) -> AnalysisOut:
    return AnalysisOut(
        **_brief(row).model_dump(),
        session_id=row.session_id,
        test_type=row.test_type,
        completed_at=row.completed_at,
        error_message=row.error_message,
        previous=_brief(previous) if previous is not None else None,
        result=row.result if row.status == "completed" else None,
    )


def _owned_analysis(db: Session, user: User, analysis_id: uuid.UUID) -> PracticeAnalysis:
    row = db.get(PracticeAnalysis, analysis_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analysis not found.")
    return row


@router.get("/sets", response_model=PracticeSetsOut)
def list_practice_sets(
    test_type: TestCode = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PracticeSetsOut:
    """Fixed practice sets for this candidate's gender, with their attempts and latest analysis."""
    profile = _profile_or_409(db, current_user)
    gender = test_engine_service.normalize_candidate_gender(profile.gender)
    sets = load_practice_sets(db, test_type, gender)
    db.commit()

    attempts = Counter(
        db.scalars(
            select(PracticeSessionSet.set_number).where(
                PracticeSessionSet.user_id == current_user.id,
                PracticeSessionSet.test_type == test_type,
            )
        ).all()
    )
    latest: dict[int, PracticeAnalysis] = {}
    for row in db.scalars(
        select(PracticeAnalysis)
        .where(PracticeAnalysis.user_id == current_user.id, PracticeAnalysis.test_type == test_type)
        .order_by(PracticeAnalysis.created_at.asc())
    ).all():
        if row.set_number is not None:
            latest[row.set_number] = row

    return PracticeSetsOut(
        test_type=test_type,
        gender=gender,
        pro_active=is_pro_active(db, current_user.id),
        sets=[
            PracticeSetOut(
                number=s.number,
                size=len(s.items),
                composition=s.composition(),
                attempts=attempts.get(s.number, 0),
                latest_analysis=_brief(latest[s.number]) if s.number in latest else None,
            )
            for s in sets
        ],
    )


@router.post(
    "/sessions/{session_id}/analyze",
    response_model=AnalysisOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def analyze_practice_session(
    session_id: uuid.UUID,
    payload: AnalyzeRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalysisOut:
    """Save a finished practice set's answers and queue its Pro analysis."""
    enforce_rate_limit(
        request,
        bucket="practice_analyze",
        max_requests=10,
        window_seconds=3600,
        user_id=str(current_user.id),
    )
    with _ANALYZE_LOCK:
        return _start_practice_analysis(session_id, payload, background_tasks, current_user, db)


def _start_practice_analysis(
    session_id: uuid.UUID,
    payload: AnalyzeRequest,
    background_tasks: BackgroundTasks,
    current_user: User,
    db: Session,
) -> AnalysisOut:
    """Reuse a pending or finished analysis of this session; otherwise queue a new one."""
    _require_pro(db, current_user)
    session = db.get(TestSession, session_id)
    if session is None or session.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test session not found.")
    if session.mode != "practice":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only practice sessions can be analysed here.",
        )
    existing = db.scalar(
        select(PracticeAnalysis)
        .where(PracticeAnalysis.session_id == session_id, PracticeAnalysis.status != "failed")
        .order_by(PracticeAnalysis.created_at.desc())
    )
    if existing is not None:
        return _full(existing)

    now = datetime.now(timezone.utc)
    items = db.scalars(select(TestSessionItem).where(TestSessionItem.session_id == session_id)).all()
    for item in items:
        if item.sequence_order not in payload.answers:
            continue
        text = (payload.answers[item.sequence_order] or "").strip()
        saved = db.scalar(select(CandidateResponse).where(CandidateResponse.session_item_id == item.id))
        if saved is None:
            db.add(
                CandidateResponse(
                    session_id=session.id,
                    session_item_id=item.id,
                    user_id=current_user.id,
                    response_text=text,
                    submitted_at=now,
                )
            )
        else:
            saved.response_text = text
            saved.submitted_at = now
    if session.status != "completed":
        session.status = "completed"
        session.completed_at = now

    set_row = db.scalar(select(PracticeSessionSet).where(PracticeSessionSet.session_id == session_id))
    code = test_engine_service.get_test_session(db, session_id).test_type

    daily_cap = get_settings().pro_daily_practice_analyses_per_test
    if daily_cap > 0:
        used_today = db.scalar(
            select(func.count())
            .select_from(PracticeAnalysis)
            .where(
                PracticeAnalysis.user_id == current_user.id,
                PracticeAnalysis.test_type == code,
                PracticeAnalysis.status != "failed",
                PracticeAnalysis.created_at > now - timedelta(hours=24),
            )
        )
        if (used_today or 0) >= daily_cap:
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"You've reached today's analysis limit for {code}. Please try again tomorrow.",
            )
    analysis = PracticeAnalysis(
        user_id=current_user.id,
        session_id=session_id,
        test_type=code,
        set_number=set_row.set_number if set_row else None,
        status="pending",
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    background_tasks.add_task(
        run_practice_analysis,
        analysis.id,
        payload.use_ai,
        sessionmaker(bind=db.get_bind(), autocommit=False, autoflush=False),
    )
    return _full(analysis)


@router.get("/analyses/{analysis_id}", response_model=AnalysisOut)
def get_practice_analysis(
    analysis_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalysisOut:
    row = _owned_analysis(db, current_user, analysis_id)
    _require_pro(db, current_user)
    previous = None
    if row.set_number is not None:
        previous = db.scalar(
            select(PracticeAnalysis)
            .where(
                PracticeAnalysis.user_id == current_user.id,
                PracticeAnalysis.test_type == row.test_type,
                PracticeAnalysis.set_number == row.set_number,
                PracticeAnalysis.status == "completed",
                PracticeAnalysis.id != row.id,
                PracticeAnalysis.created_at < row.created_at,
            )
            .order_by(PracticeAnalysis.created_at.desc())
            .limit(1)
        )
    return _full(row, previous)


@router.get("/analyses/{analysis_id}/pdf")
def download_practice_analysis_pdf(
    analysis_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    row = _owned_analysis(db, current_user, analysis_id)
    _require_pro(db, current_user)
    if row.status != "completed" or not row.result:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This analysis is not ready yet.")
    name = (
        db.scalar(select(CandidateProfile.full_name).where(CandidateProfile.user_id == current_user.id))
        or current_user.email
    )
    pdf_bytes = build_practice_pdf(row.result, name, row.created_at)
    label = f"{row.test_type.lower()}_set{row.set_number}" if row.set_number else row.test_type.lower()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="reflect_practice_{label}.pdf"'},
    )


@router.get("/dashboard", response_model=DashboardOut)
def practice_dashboard(
    test_type: TestCode = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardOut:
    """Totals across every analysed practice set of one test."""
    _require_pro(db, current_user)
    rows = db.scalars(
        select(PracticeAnalysis)
        .where(PracticeAnalysis.user_id == current_user.id, PracticeAnalysis.test_type == test_type)
        .order_by(PracticeAnalysis.created_at.asc())
    ).all()
    done = [r for r in rows if r.status == "completed" and r.result]

    totals = Counter()
    olq: dict[str, Counter] = {}
    flags: dict[str, dict] = {}
    improvements: list[str] = []
    for row in done:
        result = row.result or {}
        totals.update(result.get("counts") or {})
        totals["attempted"] += int(result.get("attempted") or 0)
        totals["total"] += int(result.get("total") or 0)
        for entry in result.get("olq_recurrence") or []:
            bucket = olq.setdefault(str(entry.get("olq")), Counter())
            bucket["ticked"] += int(entry.get("ticked") or 0)
            bucket["needs_work"] += int(entry.get("needs_work") or 0)
            bucket["sets"] += 1
        for flag in result.get("flags") or []:
            kind = str(flag.get("kind"))
            slot = flags.setdefault(
                kind, {"kind": kind, "title": flag.get("title"), "severity": flag.get("severity"), "sets": 0}
            )
            slot["sets"] += 1
    for row in reversed(done):
        for note in (row.result or {}).get("improvements") or []:
            if note not in improvements:
                improvements.append(note)

    return DashboardOut(
        test_type=test_type,
        analyses=[_brief(r) for r in reversed(rows)],
        totals=dict(totals),
        olq_totals=sorted(
            ({"olq": name, **dict(c)} for name, c in olq.items()),
            key=lambda e: (-e.get("ticked", 0), e["olq"]),
        ),
        frequent_flags=sorted(flags.values(), key=lambda f: -f["sets"]),
        improvements=improvements[:5],
    )
