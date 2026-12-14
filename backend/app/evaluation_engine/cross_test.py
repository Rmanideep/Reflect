from collections import defaultdict
from enum import Enum
import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvaluatorOutput,
    EvidenceDirection,
    PIQContextInput,
    ResponseInput,
)


class PatternStatus(str, Enum):
    """Calibrated status for a behavioural dimension across responses or tests."""

    CONVERGENT = "convergent"
    MIXED_EVIDENCE = "mixed_evidence"
    INSUFFICIENT_EVIDENCE = "insufficient_evidence"


class DimensionPattern(BaseModel):
    """Cross-test synthesis for a single potentially relevant behavioural dimension."""

    dimension: str
    test_types_observed: list[str]
    supporting_evidence_ids: list[uuid.UUID] = Field(default_factory=list)
    potential_olqs: list[str] = Field(default_factory=list)
    constructive_count: int = 0
    needs_reflection_count: int = 0
    neutral_count: int = 0
    status: PatternStatus
    confidence_label: ConfidenceLabel
    alternative_interpretations: list[str] = Field(default_factory=list)


class RecurringOLQ(BaseModel):
    """Evidence-grounded OLQ observed across one or more tests."""

    olq: str
    test_types: list[str] = Field(default_factory=list)
    occurrence_count: int = 0
    constructive_count: int = 0
    needs_reflection_count: int = 0
    evidence_quotes: list[str] = Field(default_factory=list)


class SkippedStimulusFlag(BaseModel):
    """Flag raised when a candidate skips a stimulus, especially negative/stressful cues."""

    test_type: str
    stimulus_text: str
    stimulus_category: str | None = None
    interpretation: str


class DuplicateWordCheck(BaseModel):
    """Consistency check across intentionally repeated WAT words."""

    word: str
    responses: list[str] = Field(default_factory=list)
    is_consistent: bool = True
    note: str


class CrossTestAnalysisResult(BaseModel):
    """Structured output of the Cross-Test Analysis Engine."""

    test_types_covered: list[str]
    dimension_patterns: list[DimensionPattern] = Field(default_factory=list)
    recurring_olqs: list[RecurringOLQ] = Field(default_factory=list)
    skipped_flags: list[SkippedStimulusFlag] = Field(default_factory=list)
    duplicate_word_checks: list[DuplicateWordCheck] = Field(default_factory=list)
    convergences: list[str] = Field(default_factory=list)
    divergences: list[str] = Field(default_factory=list)
    contextual_differences: list[str] = Field(default_factory=list)
    insufficient_data_notes: list[str] = Field(default_factory=list)
    piq_context_notes: list[str] = Field(default_factory=list)
    limitations: str
    reflection_prompts: list[str] = Field(default_factory=list)


OFFICIAL_15_OLQS: tuple[str, ...] = (
    "Effective Intelligence",
    "Reasoning Ability",
    "Organizing Ability",
    "Power of Expression",
    "Social Adaptability",
    "Cooperation",
    "Sense of Responsibility",
    "Initiative",
    "Self-Confidence",
    "Speed of Decision",
    "Ability to Influence the Group",
    "Liveliness",
    "Determination",
    "Courage",
    "Stamina",
)

_OLQ_ALIASES: dict[str, str] = {
    "effective intelligence": "Effective Intelligence",
    "practicality": "Effective Intelligence",
    "vigilance": "Effective Intelligence",
    "reasoning ability": "Reasoning Ability",
    "analytical thinking": "Reasoning Ability",
    "organizing ability": "Organizing Ability",
    "organized planning": "Organizing Ability",
    "planning": "Organizing Ability",
    "power of expression": "Power of Expression",
    "expression": "Power of Expression",
    "communication": "Power of Expression",
    "social adaptability": "Social Adaptability",
    "social adjustment": "Social Adaptability",
    "cooperation": "Cooperation",
    "teamwork": "Cooperation",
    "sense of responsibility": "Sense of Responsibility",
    "responsibility": "Sense of Responsibility",
    "duty": "Sense of Responsibility",
    "integrity": "Sense of Responsibility",
    "initiative": "Initiative",
    "self-confidence": "Self-Confidence",
    "self confidence": "Self-Confidence",
    "confidence": "Self-Confidence",
    "speed of decision": "Speed of Decision",
    "decisiveness": "Speed of Decision",
    "ability to influence the group": "Ability to Influence the Group",
    "ability to influence": "Ability to Influence the Group",
    "leadership": "Ability to Influence the Group",
    "leadership qualities": "Ability to Influence the Group",
    "liarship": "Ability to Influence the Group",
    "liveliness": "Liveliness",
    "optimism": "Liveliness",
    "determination": "Determination",
    "determined effort": "Determination",
    "perseverance": "Determination",
    "courage": "Courage",
    "stamina": "Stamina",
    "endurance": "Stamina",
}


def normalize_olq(name: str) -> str | None:
    """Map an OLQ label/alias to one of the 15 official Indian Armed Forces OLQs."""
    clean = name.strip().lower().replace("_", " ")
    if not clean:
        return None
    if clean in _OLQ_ALIASES:
        return _OLQ_ALIASES[clean]
    for official in OFFICIAL_15_OLQS:
        if official.lower() in clean or clean in official.lower():
            return official
    return None


class CrossTestAnalysisEngine:
    """Synthesises evidence across TAT, WAT, SRT, and SDT evaluators while preserving uncertainty."""

    def analyze(
        self,
        evaluator_outputs: list[EvaluatorOutput],
        responses_by_id: dict[uuid.UUID, ResponseInput],
        piq_context: PIQContextInput | None = None,
    ) -> CrossTestAnalysisResult:
        covered_tests = sorted({out.test_type.value for out in evaluator_outputs})
        all_items: list[CommonEvidenceItem] = [
            item for out in evaluator_outputs for item in out.evidence_items
        ]

        grouped: dict[str, list[CommonEvidenceItem]] = defaultdict(list)
        for item in all_items:
            if item.is_insufficient_evidence:
                continue
            # Only group items whose response_id is traceable to original responses
            if item.response_id not in responses_by_id:
                continue
            for dim in item.potential_dimensions:
                grouped[dim].append(item)

        patterns: list[DimensionPattern] = []
        for dimension, items in sorted(grouped.items()):
            test_types = sorted({i.test_type.value for i in items})
            evidence_ids = [i.evidence_id for i in items]
            olqs = sorted({olq for i in items for olq in i.potential_olqs})

            constructive = sum(
                1 for i in items if i.evidence_direction == EvidenceDirection.CONSTRUCTIVE
            )
            needs_reflection = sum(
                1 for i in items if i.evidence_direction == EvidenceDirection.NEEDS_REFLECTION
            )
            neutral = sum(
                1 for i in items if i.evidence_direction == EvidenceDirection.NEUTRAL
            )

            total_directional = constructive + needs_reflection
            if total_directional < 2:
                status = PatternStatus.INSUFFICIENT_EVIDENCE
                confidence = ConfidenceLabel.INSUFFICIENT_EVIDENCE
                alt = [
                    "Fewer than two directional observations exist for this dimension; "
                    "more responses are needed before identifying a recurring pattern."
                ]
            elif constructive > 0 and needs_reflection > 0:
                status = PatternStatus.MIXED_EVIDENCE
                confidence = ConfidenceLabel.LOW
                alt = [
                    "Mixed signals across responses may reflect different stimulus demands "
                    "rather than behavioural inconsistency."
                ]
            else:
                status = PatternStatus.CONVERGENT
                confidence = (
                    ConfidenceLabel.MODERATE if len(test_types) >= 2 else ConfidenceLabel.LOW
                )
                alt = [
                    "Recurring themes in written practice exercises may reflect test-taking style "
                    "and are not proof of a fixed personality characteristic."
                ]

            patterns.append(
                DimensionPattern(
                    dimension=dimension,
                    test_types_observed=test_types,
                    supporting_evidence_ids=evidence_ids,
                    potential_olqs=olqs,
                    constructive_count=constructive,
                    needs_reflection_count=needs_reflection,
                    neutral_count=neutral,
                    status=status,
                    confidence_label=confidence,
                    alternative_interpretations=alt,
                )
            )

        convergences: list[str] = []
        divergences: list[str] = []
        for p in patterns:
            if p.status == PatternStatus.CONVERGENT and len(p.test_types_observed) >= 2:
                direction = "constructive" if p.constructive_count > 0 else "needs_reflection"
                convergences.append(
                    f"'{p.dimension}' appeared consistently ({direction}) across {', '.join(p.test_types_observed)}."
                )
            elif p.status == PatternStatus.MIXED_EVIDENCE:
                divergences.append(
                    f"'{p.dimension}' showed mixed evidence ({p.constructive_count} constructive, "
                    f"{p.needs_reflection_count} needs_reflection) across {', '.join(p.test_types_observed)}."
                )

        insufficient_notes: list[str] = []
        if len(covered_tests) < 2:
            insufficient_notes.append(
                f"Only {covered_tests[0] if covered_tests else 'no'} test data was provided; "
                "cross-test comparison requires at least two completed test types."
            )
        if not all_items or all(i.is_insufficient_evidence for i in all_items):
            insufficient_notes.append(
                "No sufficient evidence items were available for cross-test pattern synthesis."
            )

        contextual_differences: list[str] = []
        if len(covered_tests) >= 2:
            contextual_differences.append(
                "Timed short-form tests (e.g., WAT/SRT) and narrative tests (e.g., TAT/SDT) "
                "place different time and framing demands on the candidate."
            )

        piq_notes: list[str] = []
        if piq_context is not None:
            if piq_context.responsibilities_held:
                piq_notes.append(
                    "Self-reported PIQ responsibilities (unverified context): "
                    f"{piq_context.responsibilities_held}"
                )
            if piq_context.activities_and_sports:
                piq_notes.append(
                    "Self-reported PIQ activities/sports (unverified context): "
                    f"{piq_context.activities_and_sports}"
                )
            if not piq_notes:
                piq_notes.append(
                    "PIQ context was supplied as candidate-reported, unverified background."
                )

        limitations = (
            "Cross-test analysis synthesises written practice responses within Reflect's own framework. "
            "It does not reproduce official SSB psychologist scoring, and PIQ details are treated "
            "strictly as self-reported context."
        )

        # Aggregate recurring OLQs across all sufficient evidence items (normalized to 15 official OLQs)
        olq_buckets: dict[str, list[CommonEvidenceItem]] = defaultdict(list)
        for item in all_items:
            if item.is_insufficient_evidence or item.response_id not in responses_by_id:
                continue
            seen_item_olqs: set[str] = set()
            for olq in item.potential_olqs:
                canonical = normalize_olq(olq)
                if canonical and canonical not in seen_item_olqs:
                    seen_item_olqs.add(canonical)
                    olq_buckets[canonical].append(item)

        recurring_olqs: list[RecurringOLQ] = []
        for olq_name, items in sorted(
            olq_buckets.items(),
            key=lambda kv: (-len({i.test_type.value for i in kv[1]}), -len(kv[1]), kv[0]),
        ):
            t_types = sorted({i.test_type.value for i in items})
            quotes = []
            for i in items:
                q = i.quoted_text.strip()
                if q and q not in quotes:
                    quotes.append(q)
            recurring_olqs.append(
                RecurringOLQ(
                    olq=olq_name,
                    test_types=t_types,
                    occurrence_count=len(items),
                    constructive_count=sum(
                        1 for i in items if i.evidence_direction == EvidenceDirection.CONSTRUCTIVE
                    ),
                    needs_reflection_count=sum(
                        1 for i in items if i.evidence_direction == EvidenceDirection.NEEDS_REFLECTION
                    ),
                    evidence_quotes=quotes[:5],
                )
            )

        # Detect skipped negative / stressful / general stimuli
        skipped_flags: list[SkippedStimulusFlag] = []
        response_test_type: dict[uuid.UUID, str] = {}
        for out in evaluator_outputs:
            for item in out.evidence_items:
                response_test_type[item.response_id] = out.test_type.value

        wat_word_groups: dict[str, list[ResponseInput]] = defaultdict(list)
        for out in evaluator_outputs:
            t_code = out.test_type.value
            if t_code == "WAT":
                for item in out.evidence_items:
                    r = responses_by_id.get(item.response_id)
                    if r and r.stimulus_text:
                        key = r.stimulus_text.split("[category:")[0].strip().lower()
                        if key and r.response_id not in {x.response_id for x in wat_word_groups[key]}:
                            wat_word_groups[key].append(r)

        for rid, resp in responses_by_id.items():
            if resp.response_text.strip():
                continue
            t_code = response_test_type.get(rid, "TEST")
            cat = (resp.stimulus_category or "").lower() or None
            stim = resp.stimulus_text or str(resp.stimulus_id or "Stimulus")
            if cat == "negative":
                interp = (
                    "Skipped a negative/stressful stimulus. In SSB psychology, skipping negative cues "
                    "may reflect hesitation, avoidance under pressure, or running out of time."
                )
            elif cat == "hazy":
                interp = (
                    "Skipped a hazy/ambiguous stimulus. May indicate difficulty structuring unclear "
                    "situations or time pressure."
                )
            else:
                interp = (
                    "Left blank/unanswered. May reflect time management constraints or uncertainty."
                )
            skipped_flags.append(
                SkippedStimulusFlag(
                    test_type=t_code,
                    stimulus_text=stim,
                    stimulus_category=cat,
                    interpretation=interp,
                )
            )

        # Duplicate WAT word consistency check
        duplicate_word_checks: list[DuplicateWordCheck] = []
        for word_key, resps in wat_word_groups.items():
            if len(resps) < 2:
                continue
            texts = [r.response_text.strip() or "[SKIPPED]" for r in resps]
            non_empty = [t for t in texts if t != "[SKIPPED]"]
            if len(non_empty) < len(texts):
                consistent = False
                note = (
                    f"Word '{word_key.upper()}' appeared {len(texts)} times, but at least one occurrence was skipped."
                )
            else:
                consistent = True
                note = (
                    f"Word '{word_key.upper()}' appeared {len(texts)} times and was answered in each occurrence; "
                    "compare tone and action orientation across both sentences."
                )
            duplicate_word_checks.append(
                DuplicateWordCheck(
                    word=word_key.upper(),
                    responses=texts,
                    is_consistent=consistent,
                    note=note,
                )
            )

        # Evaluate timed response volume & completion rate in WAT and SRT
        for timed_test in ("WAT", "SRT"):
            t_resps = [
                r for rid, r in responses_by_id.items() if response_test_type.get(rid) == timed_test
            ]
            if not t_resps:
                continue
            attempted = sum(1 for r in t_resps if r.response_text.strip())
            total_t = len(t_resps)
            skipped_t = total_t - attempted
            if skipped_t > 0 or attempted < 10:
                divergences.append(
                    f"Timed completion in {timed_test}: {attempted}/{total_t} item(s) attempted "
                    f"({skipped_t} skipped). Fewer or incomplete {timed_test} responses weaken evidence for "
                    "Speed of Decision, Stamina, and mental agility under timed pressure."
                )

        return CrossTestAnalysisResult(
            test_types_covered=covered_tests,
            dimension_patterns=patterns,
            recurring_olqs=recurring_olqs,
            skipped_flags=skipped_flags,
            duplicate_word_checks=duplicate_word_checks,
            convergences=convergences,
            divergences=divergences,
            contextual_differences=contextual_differences,
            insufficient_data_notes=insufficient_notes,
            piq_context_notes=piq_notes,
            limitations=limitations,
            reflection_prompts=[
                "Where your responses differed across tests, what changed in how you approached the prompt?",
                "Do your written responses reflect concrete actions rather than general statements?",
            ],
        )
