from collections import OrderedDict
from datetime import datetime
import hashlib
import json
from pathlib import Path
import threading
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.evaluation_engine import Evaluation, EvidenceItem, Report
from app.database.models.identity import CandidateProfile, PIQProfile, User
from app.database.models.interview import InterviewAnswer
from app.database.models.lecturette import LecturetteAttempt
from app.database.models.practice import PracticeAnalysis
from app.database.models.screening import OirAttempt, SavedAttempt
from app.interview.curriculum import get_lesson_by_id
from app.evaluation_engine.pdf_report import build_report_pdf
from app.evaluation_engine.reports import ReportHistoryItem, list_user_reports, resolve_candidate_name

router = APIRouter(prefix="/api/v1/reports", tags=["Reports & History"])


def _slim_dashboard_highlights(raw: object) -> list[dict[str, object]]:
    """Trim booklet_highlights to only the fields the Dashboard aggregates."""
    if not isinstance(raw, list):
        return []
    slim: list[dict[str, object]] = []
    for entry in raw:
        if not isinstance(entry, dict):
            continue
        slim.append(
            {
                "test_type": entry.get("test_type", ""),
                "color": entry.get("color", "yellow"),
                "potential_olqs": entry.get("potential_olqs") or [],
            }
        )
    return slim


class DashboardReportSummaryOut(BaseModel):
    report_id: uuid.UUID
    summary: str
    booklet_highlights: list[dict[str, object]] = Field(default_factory=list)
    created_at: datetime


class DashboardInitOut(BaseModel):
    reports: list[ReportHistoryItem] = Field(default_factory=list)
    latest_detail: DashboardReportSummaryOut | None = None


def _build_dashboard_summary(report: Report) -> DashboardReportSummaryOut:
    sidecar = _report_details(report)
    return DashboardReportSummaryOut(
        report_id=report.id,
        summary=report.summary,
        booklet_highlights=_slim_dashboard_highlights(sidecar.get("booklet_highlights")),
        created_at=report.created_at,
    )


def _report_details(report: Report) -> dict[str, object]:
    """Report extras from the database; older local reports only have them in data/reports/."""
    if report.details:
        return dict(report.details)
    legacy = Path(__file__).resolve().parents[3] / "data" / "reports" / f"{report.id}.json"
    if legacy.is_file():
        try:
            return json.loads(legacy.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


class StoredEvidenceOut(BaseModel):
    id: uuid.UUID
    response_id: uuid.UUID
    quoted_text: str
    observation: str
    interpretation: str | None = None
    recommendation: str | None = None
    potential_dimension: str | None = None
    confidence_label: str
    alternative_interpretation: str | None = None
    is_insufficient_evidence: bool


class ReportDetailOut(BaseModel):
    report_id: uuid.UUID
    evaluation_id: uuid.UUID
    session_id: uuid.UUID
    summary: str
    limitations: str
    reflection_prompts: list[str] = Field(default_factory=list)
    model_provider: str | None = None
    model_identifier: str | None = None
    prompt_version: str | None = None
    evidence_items: list[StoredEvidenceOut] = Field(default_factory=list)
    personality_narrative: str | None = None
    booklet_highlights: list[dict[str, object]] = Field(default_factory=list)
    recurring_olqs: list[dict[str, object]] = Field(default_factory=list)
    contradictions: list[str] = Field(default_factory=list)
    skipped_flags: list[dict[str, object]] = Field(default_factory=list)
    duplicate_word_checks: list[dict[str, object]] = Field(default_factory=list)
    created_at: datetime


class UnifiedAttemptItem(BaseModel):
    id: str
    kind: str
    category: str
    title: str
    subtitle: str
    status: str
    href: str | None = None
    created_at: datetime


class UnifiedAttemptDetailOut(BaseModel):
    id: str
    kind: str
    title: str
    subtitle: str
    status: str
    created_at: datetime | None = None
    data: dict[str, object] = Field(default_factory=dict)


@router.get("/history", response_model=list[UnifiedAttemptItem])
def get_all_my_attempts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UnifiedAttemptItem]:
    """Unified chronological list of every saved test & practice attempt for introspection."""
    items: list[UnifiedAttemptItem] = []

    # 1. Full Test Battery evaluations & reports
    for r in list_user_reports(current_user.id, db):
        items.append(
            UnifiedAttemptItem(
                id=str(r.report_id or r.evaluation_id),
                kind="full_test",
                category="Full Test",
                title="Full Psychology Battery",
                subtitle=r.summary[:120] if r.summary else "Pending evaluation",
                status=r.status,
                href=f"/reports/{r.report_id}" if r.report_id else None,
                created_at=r.created_at,
            )
        )

    # 2. OIR attempts
    oir_rows = db.scalars(
        select(OirAttempt)
        .where(OirAttempt.user_id == current_user.id)
        .order_by(desc(OirAttempt.created_at))
        .limit(100)
    ).all()
    for o in oir_rows:
        subtitle = (
            f"{o.oir_band} · {o.correct}/{o.total} ({o.percentage}%)"
            if o.oir_band.startswith("OIR")
            else f"{o.oir_band} · {o.total - o.unanswered}/{o.total} answered"
        )
        items.append(
            UnifiedAttemptItem(
                id=str(o.id),
                kind="oir",
                category="OIR",
                title=o.title,
                subtitle=subtitle,
                status="completed",
                href=f"/reports/attempts/oir/{o.id}",
                created_at=o.created_at,
            )
        )

    # 3. PPDT & PIQ-based questionnaire attempts
    saved_rows = db.scalars(
        select(SavedAttempt)
        .where(SavedAttempt.user_id == current_user.id)
        .order_by(desc(SavedAttempt.created_at))
        .limit(100)
    ).all()
    for sa in saved_rows:
        category = "PPDT" if sa.kind == "ppdt" else "PIQ Questionnaire"
        items.append(
            UnifiedAttemptItem(
                id=str(sa.id),
                kind=sa.kind,
                category=category,
                title=sa.title,
                subtitle=sa.summary[:120] if sa.summary else "Completed attempt",
                status="completed",
                href=f"/reports/attempts/{sa.kind}/{sa.id}",
                created_at=sa.created_at,
            )
        )

    # 3b. Personalized PIQ Questionnaire lesson (keep only piq-personal, exclude practice lessons)
    piq_lesson_rows = db.scalars(
        select(InterviewAnswer)
        .where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.lesson_id == "piq-personal",
        )
        .order_by(desc(InterviewAnswer.updated_at))
    ).all()
    if piq_lesson_rows:
        latest_piq_at = max(r.updated_at or r.created_at for r in piq_lesson_rows)
        items.append(
            UnifiedAttemptItem(
                id="piq-personal",
                kind="interview_lesson",
                category="PIQ Questionnaire",
                title="Personalized PIQ Questionnaire",
                subtitle=f"{len(piq_lesson_rows)} answered question(s)",
                status="completed",
                href="/reports/attempts/interview_lesson/piq-personal",
                created_at=latest_piq_at,
            )
        )

    # 4. Lecturette attempts
    lec_rows = db.scalars(
        select(LecturetteAttempt)
        .where(LecturetteAttempt.user_id == current_user.id)
        .order_by(desc(LecturetteAttempt.created_at))
        .limit(100)
    ).all()
    for lec in lec_rows:
        score_note = f"Score {lec.overall_score}/100" if lec.overall_score is not None else lec.topic_level
        items.append(
            UnifiedAttemptItem(
                id=str(lec.id),
                kind="lecturette",
                category="Lecturette",
                title=lec.topic_title,
                subtitle=f"{lec.topic_level} · {score_note}" if lec.overall_score is not None else score_note,
                status=lec.status or "completed",
                href=f"/reports/attempts/lecturette/{lec.id}",
                created_at=lec.created_at,
            )
        )

    # 5. Practice analyses (TAT / WAT / SRT / SDT)
    practice_rows = db.scalars(
        select(PracticeAnalysis)
        .where(PracticeAnalysis.user_id == current_user.id)
        .order_by(desc(PracticeAnalysis.created_at))
        .limit(100)
    ).all()
    for row in practice_rows:
        result = row.result or {}
        counts = result.get("counts") or {}
        set_label = f"Set {row.set_number}" if row.set_number else "Custom test"
        if row.status == "completed":
            red = int(counts.get("red") or 0)
            subtitle = (
                f"{red} answer{'s' if red != 1 else ''} need work"
                if red
                else f"{counts.get('green', 0)} practical · {counts.get('yellow', 0)} ordinary"
            )
        elif row.status == "pending":
            subtitle = "Marking in progress"
        else:
            subtitle = row.error_message or "Analysis failed"
        items.append(
            UnifiedAttemptItem(
                id=str(row.id),
                kind="practice",
                category="Practice",
                title=f"{row.test_type} {set_label}",
                subtitle=subtitle,
                status=row.status,
                href=f"/practice/analysis/{row.id}" if row.status == "completed" else None,
                created_at=row.created_at,
            )
        )

    # 6. Regular interview lessons (PIQ personal stays under PIQ Questionnaire)
    lesson_rows = db.scalars(
        select(InterviewAnswer)
        .where(
            InterviewAnswer.user_id == current_user.id,
            InterviewAnswer.lesson_id != "piq-personal",
        )
        .order_by(desc(InterviewAnswer.updated_at))
    ).all()
    lessons: dict[str, list[InterviewAnswer]] = {}
    for row in lesson_rows:
        lessons.setdefault(row.lesson_id, []).append(row)
    for lesson_id, rows in lessons.items():
        found = get_lesson_by_id(lesson_id)
        title = found[1]["title"] if found else lesson_id.replace("-", " ").replace("_", " ").title()
        latest_at = max(r.updated_at or r.created_at for r in rows)
        items.append(
            UnifiedAttemptItem(
                id=lesson_id,
                kind="interview_lesson",
                category="Interview",
                title=title,
                subtitle=f"{len(rows)} answered question(s)",
                status="completed",
                href=f"/interview/{lesson_id}",
                created_at=latest_at,
            )
        )

    items.sort(key=lambda x: x.created_at, reverse=True)
    return items


@router.get("/attempts/{kind}/{attempt_id}", response_model=UnifiedAttemptDetailOut)
def get_my_attempt_detail(
    kind: str,
    attempt_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UnifiedAttemptDetailOut:
    """Return full saved snapshot of a user's attempt for introspection."""
    if kind == "interview_lesson":
        rows = db.scalars(
            select(InterviewAnswer)
            .where(
                InterviewAnswer.user_id == current_user.id,
                InterviewAnswer.lesson_id == attempt_id,
            )
            .order_by(InterviewAnswer.question_id)
        ).all()
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found.")
        label = attempt_id.replace("-", " ").replace("_", " ").title()
        return UnifiedAttemptDetailOut(
            id=attempt_id,
            kind=kind,
            title=f"Interview Lesson · {label}",
            subtitle=f"{len(rows)} saved answer(s)",
            status="completed",
            created_at=max(r.updated_at or r.created_at for r in rows),
            data={
                "answers": [
                    {
                        "question_id": r.question_id,
                        "answer_text": r.answer_text,
                        "ai_analysis": r.ai_analysis,
                        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
                    }
                    for r in rows
                ]
            },
        )

    try:
        uid = uuid.UUID(attempt_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid attempt id.") from exc

    if kind == "oir":
        row = db.get(OirAttempt, uid)
        if row is None or row.user_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found.")
        return UnifiedAttemptDetailOut(
            id=str(row.id),
            kind=kind,
            title=row.title,
            subtitle=f"{row.oir_band} · {row.total - row.unanswered}/{row.total} answered",
            status="completed",
            created_at=row.created_at,
            data={
                "band_note": row.band_note,
                "total": row.total,
                "correct": row.correct,
                "incorrect": row.incorrect,
                "unanswered": row.unanswered,
                "percentage": row.percentage,
                "duration_seconds": row.duration_seconds,
                "review": row.review or [],
            },
        )

    if kind in {"ppdt", "piq_random", "piq_ciq"}:
        row = db.get(SavedAttempt, uid)
        if row is None or row.user_id != current_user.id or row.kind != kind:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found.")
        return UnifiedAttemptDetailOut(
            id=str(row.id),
            kind=row.kind,
            title=row.title,
            subtitle=row.summary,
            status="completed",
            created_at=row.created_at,
            data={"payload": row.payload or {}, "result": row.result or {}},
        )

    if kind == "lecturette":
        row = db.get(LecturetteAttempt, uid)
        if row is None or row.user_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found.")
        has_audio = bool(row.audio_path and Path(row.audio_path).is_file())
        history_rows = db.scalars(
            select(LecturetteAttempt)
            .where(LecturetteAttempt.user_id == current_user.id)
            .order_by(desc(LecturetteAttempt.created_at))
            .limit(20)
        ).all()
        return UnifiedAttemptDetailOut(
            id=str(row.id),
            kind=kind,
            title=row.topic_title,
            subtitle=f"{row.topic_level}" + (f" · Score {row.overall_score}/100" if row.overall_score is not None else ""),
            status=row.status or "completed",
            created_at=row.created_at,
            data={
                "prep_notes": row.prep_notes,
                "speech_text": row.speech_text,
                "duration_seconds": row.duration_seconds,
                "overall_score": row.overall_score,
                "category_scores": row.category_scores,
                "ai_analysis": row.ai_analysis,
                "assessment_result": row.assessment_result,
                "speech_metrics": row.speech_metrics,
                "error_message": row.error_message,
                "audio_url": f"/api/v1/lecturette/attempts/{row.id}/audio" if has_audio else None,
                "history": [
                    {
                        "id": str(h.id),
                        "topic_title": h.topic_title,
                        "overall_score": h.overall_score,
                        "created_at": h.created_at.isoformat(),
                    }
                    for h in history_rows
                ],
            },
        )

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unsupported attempt type.")


@router.get("", response_model=list[ReportHistoryItem])
def get_my_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReportHistoryItem]:
    """List all saved evaluation reports belonging to the authenticated candidate."""
    return list_user_reports(current_user.id, db)


@router.get("/dashboard/init", response_model=DashboardInitOut)
def get_dashboard_init(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardInitOut:
    """Single round-trip bootstrap for the Dashboard: report list + slim latest report summary."""
    reports = list_user_reports(current_user.id, db)
    first_id = next((r.report_id for r in reports if r.report_id is not None), None)
    latest_detail: DashboardReportSummaryOut | None = None
    if first_id is not None:
        report = db.get(Report, first_id)
        if report is not None and report.user_id == current_user.id:
            latest_detail = _build_dashboard_summary(report)
    return DashboardInitOut(reports=reports, latest_detail=latest_detail)


@router.get("/{report_id}", response_model=ReportDetailOut)
def get_report_detail(
    report_id: uuid.UUID,
    view: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportDetailOut:
    """Retrieve a single saved report and its evidence items (user-isolated).

    Pass `?view=dashboard` to skip loading raw EvidenceItem rows and return only slim
    booklet_highlights needed by the Dashboard overview.
    """
    report = db.get(Report, report_id)
    if report is None or report.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    evaluation = db.get(Evaluation, report.evaluation_id)
    if evaluation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evaluation record not found.",
        )

    sidecar = _report_details(report)

    if view == "dashboard":
        return ReportDetailOut(
            report_id=report.id,
            evaluation_id=report.evaluation_id,
            session_id=evaluation.session_id,
            summary=report.summary,
            limitations="",
            reflection_prompts=[],
            model_provider=None,
            model_identifier=None,
            prompt_version=None,
            evidence_items=[],
            personality_narrative=None,
            booklet_highlights=_slim_dashboard_highlights(sidecar.get("booklet_highlights")),
            recurring_olqs=[],
            contradictions=[],
            skipped_flags=[],
            duplicate_word_checks=[],
            created_at=report.created_at,
        )

    items = db.scalars(
        select(EvidenceItem).where(EvidenceItem.evaluation_id == evaluation.id)
    ).all()

    return ReportDetailOut(
        report_id=report.id,
        evaluation_id=report.evaluation_id,
        session_id=evaluation.session_id,
        summary=report.summary,
        limitations=report.limitations,
        reflection_prompts=report.reflection_prompts or [],
        model_provider=evaluation.model_provider,
        model_identifier=evaluation.model_identifier,
        prompt_version=evaluation.prompt_version,
        evidence_items=[
            StoredEvidenceOut(
                id=item.id,
                response_id=item.response_id,
                quoted_text=item.quoted_text,
                observation=item.observation,
                interpretation=item.interpretation,
                recommendation=item.recommendation,
                potential_dimension=item.potential_dimension,
                confidence_label=item.confidence_label,
                alternative_interpretation=item.alternative_interpretation,
                is_insufficient_evidence=item.is_insufficient_evidence,
            )
            for item in items
        ],
        personality_narrative=sidecar.get("personality_narrative"),  # type: ignore[arg-type]
        booklet_highlights=sidecar.get("booklet_highlights", []),  # type: ignore[arg-type]
        recurring_olqs=sidecar.get("recurring_olqs", []),  # type: ignore[arg-type]
        contradictions=sidecar.get("contradictions", []),  # type: ignore[arg-type]
        skipped_flags=sidecar.get("skipped_flags", []),  # type: ignore[arg-type]
        duplicate_word_checks=sidecar.get("duplicate_word_checks", []),  # type: ignore[arg-type]
        created_at=report.created_at,
    )


_PDF_CACHE: OrderedDict[str, tuple[str, str, bytes]] = OrderedDict()
_PDF_CACHE_LOCK = threading.Lock()
_PDF_CACHE_MAX = 40


@router.get("/{report_id}/pdf")
def download_report_pdf(
    report_id: uuid.UUID,
    if_none_match: str | None = Header(default=None, alias="If-None-Match"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Generate and download a complete color-coded SSB Psychologist PDF report (cached)."""
    report = db.get(Report, report_id)
    if report is None or report.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    # Fetch PIQ and CandidateProfile in a single round-trip.
    profile_row = db.execute(
        select(PIQProfile, CandidateProfile.full_name)
        .select_from(User)
        .outerjoin(PIQProfile, PIQProfile.user_id == User.id)
        .outerjoin(CandidateProfile, CandidateProfile.user_id == User.id)
        .where(User.id == current_user.id)
    ).first()
    piq = profile_row[0] if profile_row else None
    raw_full_name = profile_row[1] if profile_row else None

    candidate_full_name = resolve_candidate_name(
        raw_full_name,
        piq.structured_data if piq is not None else None,
    )
    fingerprint_raw = (
        f"pdf-v5:{report.id}:{getattr(report, 'updated_at', report.created_at)}:"
        f"{getattr(piq, 'updated_at', '') if piq is not None else ''}:"
        f"{candidate_full_name or current_user.email}"
    )
    fingerprint = hashlib.sha256(fingerprint_raw.encode("utf-8")).hexdigest()[:24]
    etag = f'"{fingerprint}"'
    filename = f"reflect_ssb_report_{str(report.id)[:8]}.pdf"
    base_headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "Cache-Control": "private, max-age=86400",
        "ETag": etag,
    }

    cache_key = str(report.id)
    with _PDF_CACHE_LOCK:
        cached = _PDF_CACHE.get(cache_key)
        if cached and cached[0] == fingerprint:
            _PDF_CACHE.move_to_end(cache_key)
            if if_none_match and if_none_match.strip() == etag:
                return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=base_headers)
            return Response(
                content=cached[2],
                media_type="application/pdf",
                headers={**base_headers, "X-PDF-Cache": "HIT"},
            )

    sidecar = _report_details(report)
    piq_summary: dict[str, str] | None = None
    if piq is not None:
        piq_summary = {
            "education": piq.education_summary or "",
            "activities": piq.activities_and_sports or "",
            "responsibilities": piq.responsibilities_held or "",
            "achievements": piq.achievements or "",
        }
    pdf_bytes = build_report_pdf(
        candidate_name=candidate_full_name or current_user.email,
        candidate_email=current_user.email,
        created_at=report.created_at,
        summary=report.summary,
        limitations=report.limitations,
        reflection_prompts=report.reflection_prompts or [],
        recurring_olqs=sidecar.get("recurring_olqs", []),  # type: ignore[arg-type]
        contradictions=sidecar.get("contradictions", []),  # type: ignore[arg-type]
        skipped_flags=sidecar.get("skipped_flags", []),  # type: ignore[arg-type]
        duplicate_word_checks=sidecar.get("duplicate_word_checks", []),  # type: ignore[arg-type]
        personality_narrative=sidecar.get("personality_narrative"),  # type: ignore[arg-type]
        booklet_highlights=sidecar.get("booklet_highlights", []),  # type: ignore[arg-type]
        piq_summary=piq_summary,
    )
    with _PDF_CACHE_LOCK:
        _PDF_CACHE[cache_key] = (fingerprint, etag, pdf_bytes)
        _PDF_CACHE.move_to_end(cache_key)
        while len(_PDF_CACHE) > _PDF_CACHE_MAX:
            _PDF_CACHE.popitem(last=False)

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={**base_headers, "X-PDF-Cache": "MISS"},
    )
