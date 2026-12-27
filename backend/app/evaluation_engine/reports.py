from datetime import datetime, timezone
import uuid

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models.evaluation_engine import Evaluation, Report
from app.evaluation_engine.critical_review import CriticalReviewResult
from app.evaluation_engine.cross_test import CrossTestAnalysisResult
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvidenceDirection,
    RunMetadata,
)


class EvidenceHighlight(BaseModel):
    """Candidate-facing evidence highlight linking exact response text to feedback."""

    evidence_id: uuid.UUID
    test_type: str
    response_id: uuid.UUID
    stimulus_id: str | None = None
    quoted_text: str
    evidence_direction: EvidenceDirection
    observation: str
    interpretation: str | None = None
    recommendation: str | None = None
    potential_dimensions: list[str] = Field(default_factory=list)
    potential_olqs: list[str] = Field(default_factory=list)
    confidence_label: ConfidenceLabel
    alternative_interpretations: list[str] = Field(default_factory=list)
    is_insufficient_evidence: bool


class CandidateReport(BaseModel):
    """Final candidate-facing reflection report produced from critically reviewed findings."""

    report_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    user_id: uuid.UUID
    test_types_covered: list[str]
    title: str
    summary: str
    evidence_highlights: list[EvidenceHighlight] = Field(default_factory=list)
    cross_test_insights: CrossTestAnalysisResult
    critical_review: CriticalReviewResult
    piq_context_used: bool = False
    personality_narrative: str | None = None
    limitations: str
    reflection_prompts: list[str] = Field(default_factory=list)
    run_metadata: RunMetadata
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ReportHistoryItem(BaseModel):
    """Lightweight report history entry for dashboard/report listings."""

    report_id: uuid.UUID | None = None
    evaluation_id: uuid.UUID
    session_id: uuid.UUID
    status: str = "completed"
    summary: str = ""
    limitations: str = ""
    reflection_prompts: list[str] = Field(default_factory=list)
    model_provider: str | None = None
    prompt_version: str | None = None
    created_at: datetime


def resolve_candidate_name(profile_name: str | None, piq_data: dict | None = None) -> str:
    """Profile name first. If that is missing, use a name stored on the PIQ form."""
    if profile_name and profile_name.strip():
        return profile_name.strip()
    if isinstance(piq_data, dict):
        for key in ("candidate_name", "full_name", "name"):
            value = piq_data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return ""


def calling_name(full_name: str | None) -> str:
    """The name used in the personality overview. Vana Chanikya is addressed as Chanikya."""
    parts = [part for part in (full_name or "").split() if part.strip()]
    return parts[-1] if parts else ""


def readable_candidate_summary(
    highlights: list[EvidenceHighlight],
    cross_test: CrossTestAnalysisResult,
    tests_label: str,
) -> str:
    """Plain summary that only restates counts and named qualities. It does not invent traits."""
    count = len(highlights)
    response_word = "response" if count == 1 else "responses"
    named = [
        item.olq
        for item in cross_test.recurring_olqs
        if item.olq and item.constructive_count >= 2 and len(item.test_types) >= 2
    ][:4]
    sentences = [
        f"This report looks at {count} written {response_word} from {tests_label}.",
    ]
    if named:
        sentences.append(
            "Qualities that appeared more than once, and only where the writing supported them, are "
            + ", ".join(named)
            + "."
        )
    else:
        sentences.append(
            "No quality appeared often enough, across enough of the writing, to treat it as a pattern."
        )
    if cross_test.skipped_flags:
        skipped = len(cross_test.skipped_flags)
        cue_word = "cue was" if skipped == 1 else "cues were"
        sentences.append(f"{skipped} {cue_word} left blank. A blank line is not read as a personality trait.")
    if cross_test.insufficient_data_notes:
        sentences.append("Some lines were too short to judge, so those stay marked as insufficient.")
    return " ".join(sentences)


class ReportGenerationEngine:
    """Produces structured candidate reports strictly from critically reviewed findings."""

    def generate(
        self,
        user_id: uuid.UUID,
        evidence_items: list[CommonEvidenceItem],
        cross_test: CrossTestAnalysisResult,
        critical_review: CriticalReviewResult,
        run_metadata: RunMetadata,
        piq_context_used: bool = False,
    ) -> CandidateReport:
        approved_set = set(critical_review.approved_evidence_ids)
        approved_items = [i for i in evidence_items if i.evidence_id in approved_set]

        highlights = [
            EvidenceHighlight(
                evidence_id=item.evidence_id,
                test_type=item.test_type.value,
                response_id=item.response_id,
                stimulus_id=item.stimulus_id,
                quoted_text=item.quoted_text,
                evidence_direction=item.evidence_direction,
                observation=item.observation,
                interpretation=item.interpretation,
                recommendation=item.recommendation,
                potential_dimensions=item.potential_dimensions,
                potential_olqs=item.potential_olqs,
                confidence_label=item.confidence_label,
                alternative_interpretations=item.alternative_interpretations,
                is_insufficient_evidence=item.is_insufficient_evidence,
            )
            for item in approved_items
        ]

        tests_label = ", ".join(cross_test.test_types_covered) or "Psychology"
        summary = readable_candidate_summary(highlights, cross_test, tests_label)

        limitations = cross_test.limitations
        if cross_test.insufficient_data_notes:
            limitations = f"{limitations} {' '.join(cross_test.insufficient_data_notes)}"

        return CandidateReport(
            user_id=user_id,
            test_types_covered=cross_test.test_types_covered,
            title=f"{tests_label} Reflection Report",
            summary=summary,
            evidence_highlights=highlights,
            cross_test_insights=cross_test,
            critical_review=critical_review,
            piq_context_used=piq_context_used,
            limitations=limitations,
            reflection_prompts=cross_test.reflection_prompts,
            run_metadata=run_metadata,
        )


def list_user_reports(user_id: uuid.UUID, db: Session) -> list[ReportHistoryItem]:
    """Retrieve one canonical entry per submitted session for a candidate (no duplicates).

    Selects only summary/metadata columns so large Report.details JSON blobs are never
    pulled from Postgres when listing report history.
    """
    stmt = (
        select(
            Evaluation.id.label("eval_id"),
            Evaluation.session_id.label("session_id"),
            Evaluation.status.label("eval_status"),
            Evaluation.model_provider.label("model_provider"),
            Evaluation.prompt_version.label("prompt_version"),
            Evaluation.created_at.label("eval_created_at"),
            Report.id.label("report_id"),
            Report.summary.label("summary"),
            Report.limitations.label("limitations"),
            Report.reflection_prompts.label("reflection_prompts"),
            Report.created_at.label("report_created_at"),
        )
        .outerjoin(Report, Report.evaluation_id == Evaluation.id)
        .where(Evaluation.user_id == user_id)
        .order_by(Evaluation.created_at.desc())
    )
    rows = db.execute(stmt).mappings().all()

    by_session: dict[uuid.UUID, dict] = {}
    for row in rows:
        sid = row["session_id"]
        existing = by_session.get(sid)
        if existing is None:
            by_session[sid] = dict(row)
            continue
        if existing["report_id"] is None and row["report_id"] is not None:
            by_session[sid] = dict(row)

    items = [
        ReportHistoryItem(
            report_id=row["report_id"],
            evaluation_id=row["eval_id"],
            session_id=row["session_id"],
            status="completed" if row["report_id"] is not None else row["eval_status"],
            summary=row["summary"] or "",
            limitations=row["limitations"] or "",
            reflection_prompts=row["reflection_prompts"] or [],
            model_provider=row["model_provider"],
            prompt_version=row["prompt_version"],
            created_at=row["report_created_at"] if row["report_id"] is not None else row["eval_created_at"],
        )
        for row in by_session.values()
    ]
    items.sort(key=lambda item: item.created_at, reverse=True)
    # Second pass: a single 4-test battery persists one Evaluation+Report row per test
    # (TAT/WAT/SRT/SDT) with identical summary/limitations created seconds apart.
    # Collapse those sibling rows so each submitted battery shows up once.
    deduped: list[ReportHistoryItem] = []
    seen_batteries: list[ReportHistoryItem] = []
    for item in items:
        is_sibling = False
        if item.report_id is not None and item.summary:
            for prev in seen_batteries:
                gap_s = abs((prev.created_at - item.created_at).total_seconds())
                if prev.summary == item.summary and gap_s <= 180.0:
                    is_sibling = True
                    break
        if is_sibling:
            continue
        deduped.append(item)
        if item.report_id is not None and item.summary:
            seen_batteries.append(item)
    return deduped
