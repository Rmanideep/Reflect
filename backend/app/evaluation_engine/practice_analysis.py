"""Short single-test analysis for Pro practice sets.

Runs the same evaluator, cross-test checks and critical review as a full evaluation,
then condenses the output into highlights, flags, improvements and OLQ recurrence.
"""

from collections.abc import Callable
from datetime import datetime, timezone
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProviderError
from app.database.models.practice import PracticeAnalysis
from app.database.models.test_engine import TestContent, TestSessionItem
from app.evaluation_engine.critical_review import CriticalReviewAgent
from app.evaluation_engine.cross_test import (
    OFFICIAL_15_OLQS,
    CrossTestAnalysisEngine,
    CrossTestAnalysisResult,
    normalize_olq,
)
from app.evaluation_engine.marking import (
    LENGTH_MINIMUMS,
    advice_for_response,
    paint_sentences,
    word_count,
)
from app.evaluation_engine.orchestrator import EvaluationOrchestrator
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    EvaluatorOutput,
    ResponseInput,
    TestTypeCode,
)
from app.test_engine import service as test_engine_service

logger = logging.getLogger(__name__)

MAX_IMPROVEMENTS = 5


def _highlight_color(item: CommonEvidenceItem | None, response_text: str) -> str:
    if item is None:
        return "yellow" if response_text.strip() else "red"
    direction = item.evidence_direction.value
    if direction == "constructive":
        return "green"
    if direction == "neutral" or (direction == "insufficient_evidence" and response_text.strip()):
        return "yellow"
    return "red"


def _canonical_olqs(raw: list[str]) -> list[str]:
    out: list[str] = []
    for name in raw:
        canon = normalize_olq(name)
        if canon and canon not in out:
            out.append(canon)
    return out


def build_response_inputs(db: Session, session_id: uuid.UUID) -> tuple[str, list[tuple[int, ResponseInput]]]:
    """Ordered (sequence, ResponseInput) pairs for every item in a session, answered or not."""
    detail = test_engine_service.get_test_session(db, session_id)
    test_type = detail.test_type
    rows = {
        row.id: row
        for row in db.scalars(select(TestSessionItem).where(TestSessionItem.session_id == session_id)).all()
    }
    pairs: list[tuple[int, ResponseInput]] = []
    for item in detail.items:
        row = rows.get(item.session_item_id)
        response = row.response if row is not None else None
        content = db.get(TestContent, item.stimulus_id)
        tags = content.annotation_tags if content and isinstance(content.annotation_tags, dict) else {}
        category = str(tags.get("category") or "").strip().lower() or None
        notes = content.notes.strip() if content and content.notes else ""
        label = item.prompt_text or f"{test_type} Item {item.sequence_order}"
        if test_type == "TAT":
            label = (
                f"TAT Slide {item.sequence_order} ({item.media_url.rsplit('/', 1)[-1]})"
                if item.media_url
                else "TAT Slide 12 (blank slide)"
            )
            if category:
                label = f"{label} [category: {category}]"
            if notes:
                label = f"{label} | PICTURE CONTEXT: {notes}"
        elif notes:
            label = f"{label} — {notes}"
        pairs.append(
            (
                item.sequence_order,
                ResponseInput(
                    response_id=response.id if response is not None else uuid.uuid4(),
                    stimulus_id=str(item.stimulus_id),
                    stimulus_text=label,
                    stimulus_category=category,
                    media_url=item.media_url,
                    response_text=(response.response_text if response is not None else "") or "",
                    response_duration_seconds=(
                        response.response_duration_seconds if response is not None else None
                    ),
                ),
            )
        )
    return test_type, pairs


def _evaluate(
    test_type: str,
    session_id: uuid.UUID,
    responses: list[ResponseInput],
    use_ai: bool,
) -> tuple[EvaluatorOutput, bool]:
    code = TestTypeCode(test_type)
    try:
        evaluator = EvaluationOrchestrator()._build_evaluators(use_ai=use_ai, practice=True)[code]
        return evaluator.evaluate(session_id=session_id, responses=responses, use_ai=use_ai), use_ai
    except LLMProviderError as exc:
        if not use_ai:
            raise
        logger.warning("AI practice analysis failed (%s); using the deterministic evaluator.", exc)
        evaluator = EvaluationOrchestrator()._build_evaluators(use_ai=False)[code]
        return evaluator.evaluate(session_id=session_id, responses=responses, use_ai=False), False


def _flags(
    test_type: str,
    highlights: list[dict],
    cross: CrossTestAnalysisResult,
) -> list[dict]:
    flags: list[dict] = []
    skipped = [h for h in highlights if not h["response_text"].strip()]
    if skipped:
        negative = [h for h in skipped if h.get("category") == "negative"]
        detail = f"{len(skipped)} of {len(highlights)} left blank."
        if negative:
            detail += f" {len(negative)} of them were negative cues, which assessors notice."
        flags.append(
            {
                "kind": "skipped",
                "severity": "red",
                "title": "Unanswered items",
                "detail": detail,
                "items": [h["sequence"] for h in skipped],
            }
        )
    minimum = LENGTH_MINIMUMS.get(test_type, 0)
    short = [h for h in highlights if h["response_text"].strip() and h["word_count"] < minimum]
    if short:
        flags.append(
            {
                "kind": "too_short",
                "severity": "yellow",
                "title": "Answers below the length target",
                "detail": f"{len(short)} answers have fewer than {minimum} words.",
                "items": [h["sequence"] for h in short],
            }
        )
    if test_type == "TAT":
        long = [h for h in highlights if h["word_count"] > 150]
        if long:
            flags.append(
                {
                    "kind": "too_long",
                    "severity": "yellow",
                    "title": "Stories over 150 words",
                    "detail": f"{len(long)} stories run past 150 words; in the real test you will run out of time.",
                    "items": [h["sequence"] for h in long],
                }
            )
    red = [h for h in highlights if h["color"] == "red" and h["response_text"].strip()]
    if red:
        flags.append(
            {
                "kind": "needs_work",
                "severity": "red",
                "title": "Answers marked red",
                "detail": f"{len(red)} written answers show avoidance, negativity or no clear action.",
                "items": [h["sequence"] for h in red],
            }
        )
    for check in cross.duplicate_word_checks:
        if not check.is_consistent:
            flags.append(
                {
                    "kind": "duplicate_word",
                    "severity": "yellow",
                    "title": f"Repeated word \u201c{check.word}\u201d answered differently",
                    "detail": check.note,
                    "items": [],
                }
            )
    return flags


def analyze_practice_session(db: Session, session_id: uuid.UUID, use_ai: bool = True) -> dict:
    """Evaluate one practice session and return the dashboard payload."""
    test_type, pairs = build_response_inputs(db, session_id)
    responses = [resp for _, resp in pairs]
    output, used_ai = _evaluate(test_type, session_id, responses, use_ai)

    responses_by_id = {resp.response_id: resp for resp in responses}
    cross = CrossTestAnalysisEngine().analyze(
        evaluator_outputs=[output],
        responses_by_id=responses_by_id,
        piq_context=None,
    )
    review = CriticalReviewAgent().review(
        evidence_items=output.evidence_items,
        responses_by_id=responses_by_id,
        cross_test=cross,
    )
    approved = set(review.approved_evidence_ids)
    evidence_by_response: dict[uuid.UUID, CommonEvidenceItem] = {}
    for item in output.evidence_items:
        if item.evidence_id in approved:
            evidence_by_response.setdefault(item.response_id, item)

    highlights: list[dict] = []
    for sequence, resp in pairs:
        item = evidence_by_response.get(resp.response_id)
        text = resp.response_text.strip()
        color = _highlight_color(item, text)
        sentences = (
            paint_sentences(text, color, item.quoted_text if item else "", test_type)
            if text
            else [("[Skipped]", "red")]
        )
        improvement = advice_for_response(
            test_type, text, (item.recommendation or "") if item else "", color
        )
        highlights.append(
            {
                "sequence": sequence,
                "stimulus_text": (resp.stimulus_text or "").split(" | PICTURE CONTEXT:")[0],
                "category": resp.stimulus_category,
                "media_url": resp.media_url,
                "response_text": text,
                "color": color,
                "sentences": [{"text": s, "color": c} for s, c in sentences],
                "observation": item.observation if item else "",
                "improvement": improvement,
                "olqs": _canonical_olqs(item.potential_olqs) if item and color == "green" else [],
                "word_count": word_count(text),
            }
        )

    recurrence = sorted(
        (
            {
                "olq": canon,
                "ticked": olq.constructive_count,
                "needs_work": olq.needs_reflection_count,
                "occurrences": olq.occurrence_count,
                "quotes": olq.evidence_quotes[:2],
            }
            for olq in cross.recurring_olqs
            if (canon := normalize_olq(olq.olq))
        ),
        key=lambda r: (-r["ticked"], -r["occurrences"], r["olq"]),
    )
    seen = {r["olq"] for r in recurrence if r["ticked"] > 0}

    improvements: list[str] = []
    for color in ("red", "yellow"):
        for h in highlights:
            note = h["improvement"].strip()
            if h["color"] == color and note and note not in improvements:
                improvements.append(note)
    for prompt in output.reflection_prompts:
        if prompt and prompt not in improvements:
            improvements.append(prompt)

    counts = {c: sum(1 for h in highlights if h["color"] == c) for c in ("green", "yellow", "red")}
    return {
        "test_type": test_type,
        "attempted": sum(1 for h in highlights if h["response_text"]),
        "total": len(highlights),
        "summary": output.summary,
        "counts": counts,
        "highlights": highlights,
        "olq_recurrence": recurrence,
        "olqs_not_seen": [o for o in OFFICIAL_15_OLQS if o not in seen],
        "flags": _flags(test_type, highlights, cross),
        "improvements": improvements[:MAX_IMPROVEMENTS],
        "used_ai": used_ai,
    }


def run_practice_analysis(
    analysis_id: uuid.UUID,
    use_ai: bool = True,
    session_factory: Callable[[], Session] | None = None,
) -> None:
    """Background job: fill in a pending PracticeAnalysis row."""
    if session_factory is None:
        from app.database.connection import SessionLocal

        session_factory = SessionLocal

    with session_factory() as db:
        analysis = db.get(PracticeAnalysis, analysis_id)
        if analysis is None:
            return
        try:
            result = analyze_practice_session(db, analysis.session_id, use_ai=use_ai)
            result["set_number"] = analysis.set_number
            analysis.result = result
            analysis.status = "completed"
            analysis.error_message = None
        except Exception as exc:  # pragma: no cover - background safety net
            logger.exception("Practice analysis %s failed: %s", analysis_id, exc)
            db.rollback()
            analysis = db.get(PracticeAnalysis, analysis_id)
            if analysis is None:
                return
            analysis.status = "failed"
            analysis.error_message = "We could not analyse this test. Please try again."
        analysis.completed_at = datetime.now(timezone.utc)
        db.commit()
