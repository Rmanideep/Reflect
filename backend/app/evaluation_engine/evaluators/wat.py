import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.marking import thought_mark, wat_improvement, word_count
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvaluatorOutput,
    EvidenceDirection,
    ResponseInput,
    TestTypeCode,
)


class WATInput(BaseModel):
    """Independent input schema for the WAT Evaluator."""

    session_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    responses: list[ResponseInput] = Field(default_factory=list)


class WATEvaluatorOutput(EvaluatorOutput):
    """WAT-specific output contract."""

    test_type: TestTypeCode = TestTypeCode.WAT


class WATEvaluator(BaseTestEvaluator):
    """Evaluates Word Association Test (WAT) responses independently."""

    test_type = TestTypeCode.WAT
    min_words_required = 5

    def evaluate_wat(self, payload: WATInput, use_ai: bool = False) -> WATEvaluatorOutput:
        result = self.evaluate(payload.session_id, payload.responses, use_ai=use_ai)
        return WATEvaluatorOutput(**result.model_dump())

    def _analyze_single_deterministic(self, item: ResponseInput) -> CommonEvidenceItem:
        """Read the line as a first thought about the cue word."""
        cleaned = " ".join(item.response_text.split())
        cue = (item.stimulus_text or "").split("[")[0].strip() or "the word"
        mark = thought_mark(cleaned)
        advice = wat_improvement(cleaned)
        if not cleaned or word_count(cleaned) < self.min_words_required:
            return CommonEvidenceItem(
                test_type=self.test_type,
                response_id=item.response_id,
                stimulus_id=item.stimulus_id,
                quoted_text=cleaned,
                observation=f"The thought for {cue} is missing or too short to read.",
                interpretation="A blank or very short line can be a blocked thought. It can also be time pressure.",
                recommendation=advice or "Write one sentence of more than four words about this word.",
                evidence_direction=EvidenceDirection.INSUFFICIENT_EVIDENCE,
                confidence_label=ConfidenceLabel.INSUFFICIENT_EVIDENCE,
                alternative_interpretations=["Brevity may be time pressure rather than avoidance."],
                is_insufficient_evidence=True,
            )
        if mark == "red":
            direction = EvidenceDirection.NEEDS_REFLECTION
            interpretation = f"The thought on {cue} pulls toward fear, blame, or avoidance."
            olqs: list[str] = []
            confidence = ConfidenceLabel.LOW
        elif mark == "green":
            direction = EvidenceDirection.CONSTRUCTIVE
            interpretation = f"The thought on {cue} says what the person would do."
            olqs = []
            confidence = ConfidenceLabel.LOW
        else:
            direction = EvidenceDirection.NEUTRAL
            interpretation = f"The line on {cue} states a meaning or a fact, not a personal thought."
            olqs = []
            confidence = ConfidenceLabel.LOW
        return CommonEvidenceItem(
            test_type=self.test_type,
            response_id=item.response_id,
            stimulus_id=item.stimulus_id,
            quoted_text=cleaned,
            observation=f"Thought on {cue}: \"{cleaned}\".",
            interpretation=interpretation,
            recommendation=advice or None,
            potential_dimensions=["thought_framing"],
            potential_olqs=olqs,
            evidence_direction=direction,
            confidence_label=confidence,
            alternative_interpretations=[
                "One timed thought is not a personality trait."
            ],
            is_insufficient_evidence=False,
        )
