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
from app.database.models.identity import PIQProfile
from app.database.models.practice import PracticeAnalysis
from app.database.models.test_engine import TestContent, TestSession, TestSessionItem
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
    PIQContextInput,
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
        large_blank_block = len(skipped) >= max(5, round(len(highlights) * 0.3))
        if negative or large_blank_block:
            detail = f"{len(skipped)} of {len(highlights)} items were left blank."
            if negative:
                detail += (
                    f" {len(negative)} of them were negative cues, which can suggest hesitation under stress"
                    " (or simply running out of time)."
                )
            else:
                detail += " Leaving a large block blank points to pacing pressure or reduced stamina."
            detail += " Suggestion: write a short, direct first step instead of pausing too long on one item."
            flags.append(
                {
                    "kind": "skipped",
                    "severity": "red",
                    "title": "Unanswered items",
                    "detail": detail,
                    "items": [h["sequence"] for h in skipped],
                }
            )
        else:
            flags.append(
                {
                    "kind": "skipped",
                    "severity": "yellow",
                    "title": "Minor time-pressure skips",
                    "detail": (
                        f"{len(skipped)} of {len(highlights)} items were left blank — isolated skips usually"
                        " reflect pacing rather than avoidance. Suggestion: keep moving with a brief practical line."
                    ),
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
                "detail": (
                    f"{len(short)} answers have fewer than {minimum} words."
                    " Suggestion: show a concrete next step so the assessor sees how you act."
                ),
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
                    "detail": (
                        f"{len(long)} stories run past 150 words."
                        " Suggestion: tighten the opening and ending using the 20-60-20 pacing rule."
                    ),
                    "items": [h["sequence"] for h in long],
                }
            )
    red = [h for h in highlights if h["color"] == "red" and h["response_text"].strip()]
    if red:
        flags.append(
            {
                "kind": "needs_work",
                "severity": "red",
                "title": "Recurring responses needing reflection",
                "detail": (
                    f"{len(red)} written answers show avoidance, negativity, reckless impulsivity, or no clear action."
                    " Suggestion: focus on calm, realistic first steps rather than blaming, escaping, or preaching."
                ),
                "items": [h["sequence"] for h in red],
            }
        )
    if len(highlights) >= 6:
        mid = len(highlights) // 2
        first_half = highlights[:mid]
        second_half = highlights[mid:]
        first_weak = sum(1 for h in first_half if h["color"] == "red" or not h["response_text"].strip())
        second_weak = sum(1 for h in second_half if h["color"] == "red" or not h["response_text"].strip())
        if second_weak >= first_weak + 3 and second_weak >= max(3, round(len(second_half) * 0.4)):
            flags.append(
                {
                    "kind": "mid_test_drop",
                    "severity": "yellow",
                    "title": "Second-half pacing / stamina drop",
                    "detail": (
                        "Responses weaken noticeably in the second half of this set compared to the start."
                        " Suggestion: practise full timed runs with steady effort through the final items."
                    ),
                    "items": [h["sequence"] for h in second_half if h["color"] == "red" or not h["response_text"].strip()],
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


def _load_piq_context(db: Session, user_id: uuid.UUID | None) -> PIQContextInput | None:
    if user_id is None:
        return None
    piq = db.scalar(select(PIQProfile).where(PIQProfile.user_id == user_id))
    if piq is None:
        return None
    return PIQContextInput(
        education_summary=piq.education_summary,
        activities_and_sports=piq.activities_and_sports,
        responsibilities_held=piq.responsibilities_held,
        achievements=piq.achievements,
    )


def analyze_practice_session(
    db: Session,
    session_id: uuid.UUID,
    use_ai: bool = True,
    user_id: uuid.UUID | None = None,
) -> dict:
    """Evaluate one practice session with within-test cross-checking and optional PIQ context."""
    test_type, pairs = build_response_inputs(db, session_id)
    responses = [resp for _, resp in pairs]
    output, used_ai = _evaluate(test_type, session_id, responses, use_ai)

    owner_id = user_id
    if owner_id is None:
        session_row = db.get(TestSession, session_id)
        owner_id = session_row.user_id if session_row is not None else None
    piq_context = _load_piq_context(db, owner_id)

    responses_by_id = {resp.response_id: resp for resp in responses}
    cross = CrossTestAnalysisEngine().analyze(
        evaluator_outputs=[output],
        responses_by_id=responses_by_id,
        piq_context=piq_context,
    )
    review = CriticalReviewAgent().review(
        evidence_items=output.evidence_items,
        responses_by_id=responses_by_id,
        cross_test=cross,
    )
    approved = set(review.approved_evidence_ids)
    evidence_by_response: dict[uuid.UUID, list[CommonEvidenceItem]] = {}
    for item in output.evidence_items:
        if item.evidence_id in approved:
            evidence_by_response.setdefault(item.response_id, []).append(item)

    _color_rank = {"red": 0, "yellow": 1, "green": 2}
    highlights: list[dict] = []
    for sequence, resp in pairs:
        items = evidence_by_response.get(resp.response_id, [])
        primary = items[0] if items else None
        text = resp.response_text.strip()
        if items:
            colors = [_highlight_color(it, text) for it in items]
            color = min(colors, key=lambda c: _color_rank.get(c, 1))
        else:
            color = _highlight_color(None, text)
        quoted = primary.quoted_text if primary else ""
        if items and len(items) > 1:
            quoted = " ".join(it.quoted_text for it in items if it.quoted_text)
        sentences = (
            paint_sentences(text, color, quoted, test_type)
            if text
            else [("[Skipped]", "red")]
        )
        merged_olqs: list[str] = []
        merged_obs: list[str] = []
        merged_recs: list[str] = []
        for it in items:
            for olq in _canonical_olqs(it.potential_olqs):
                if olq not in merged_olqs:
                    merged_olqs.append(olq)
            obs = (it.observation or "").strip()
            if obs and obs not in merged_obs:
                merged_obs.append(obs)
            rec = (it.recommendation or "").strip()
            if rec and rec not in merged_recs:
                merged_recs.append(rec)
        improvement = advice_for_response(
            test_type, text, " ".join(merged_recs), color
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
                "observation": " ".join(merged_obs),
                "improvement": improvement,
                "olqs": merged_olqs,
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
        "piq_context_notes": list(cross.piq_context_notes or []),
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
            result = analyze_practice_session(
                db, analysis.session_id, use_ai=use_ai, user_id=analysis.user_id
            )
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
