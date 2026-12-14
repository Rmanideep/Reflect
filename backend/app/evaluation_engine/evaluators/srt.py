import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.schemas import EvaluatorOutput, ResponseInput, TestTypeCode


class SRTInput(BaseModel):
    """Independent input schema for the SRT Evaluator."""

    session_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    responses: list[ResponseInput] = Field(default_factory=list)


class SRTEvaluatorOutput(EvaluatorOutput):
    """SRT-specific output contract."""

    test_type: TestTypeCode = TestTypeCode.SRT


class SRTEvaluator(BaseTestEvaluator):
    """Evaluates Situation Reaction Test (SRT) responses independently."""

    test_type = TestTypeCode.SRT
    min_words_required = 4

    def evaluate_srt(self, payload: SRTInput, use_ai: bool = False) -> SRTEvaluatorOutput:
        result = self.evaluate(payload.session_id, payload.responses, use_ai=use_ai)
        return SRTEvaluatorOutput(**result.model_dump())

    def _deterministic_interpretation(self, words: list[str]) -> str:
        return "Reaction states concrete action steps suitable for practical decision review."

    def _default_dimensions(self) -> list[str]:
        return ["practical_decision_making", "responsibility"]

    def _default_potential_olqs(self) -> list[str]:
        return ["sense_of_responsibility", "decision_making"]
