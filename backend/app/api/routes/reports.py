from datetime import datetime
import json
from pathlib import Path
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.evaluation_engine import Evaluation, EvidenceItem, Report
from app.database.models.identity import CandidateProfile, PIQProfile, User
from app.evaluation_engine.pdf_report import build_report_pdf
from app.evaluation_engine.reports import ReportHistoryItem, list_user_reports, resolve_candidate_name

router = APIRouter(prefix="/api/v1/reports", tags=["Reports & History"])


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


@router.get("", response_model=list[ReportHistoryItem])
def get_my_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReportHistoryItem]:
    """List all saved evaluation reports belonging to the authenticated candidate."""
    return list_user_reports(current_user.id, db)


@router.get("/{report_id}", response_model=ReportDetailOut)
def get_report_detail(
    report_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportDetailOut:
    """Retrieve a single saved report and its evidence items (user-isolated)."""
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

    evaluation_ids = [evaluation.id]
    if report.run_id is not None:
        evaluation_ids = list(
            db.scalars(
                select(Report.evaluation_id).where(
                    Report.run_id == report.run_id, Report.user_id == current_user.id
                )
            ).all()
        )
    items = db.scalars(
        select(EvidenceItem).where(EvidenceItem.evaluation_id.in_(evaluation_ids))
    ).all()

    sidecar = _report_details(report)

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


@router.get("/{report_id}/pdf")
def download_report_pdf(
    report_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Generate and download a complete color-coded SSB Psychologist PDF report."""
    report = db.get(Report, report_id)
    if report is None or report.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    sidecar = _report_details(report)

    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == current_user.id))
    candidate_full_name = resolve_candidate_name(
        db.scalar(select(CandidateProfile.full_name).where(CandidateProfile.user_id == current_user.id)),
        piq.structured_data if piq is not None else None,
    )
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
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="reflect_ssb_report_{str(report.id)[:8]}.pdf"',
        },
    )
