import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.schemas import EvaluatorOutput, ResponseInput, TestTypeCode


class TATInput(BaseModel):
    """Independent input schema for the TAT Evaluator."""

    session_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    responses: list[ResponseInput] = Field(default_factory=list)


class TATEvaluatorOutput(EvaluatorOutput):
    """TAT-specific output contract."""

    test_type: TestTypeCode = TestTypeCode.TAT


class TATEvaluator(BaseTestEvaluator):
    """Evaluates Thematic Apperception Test (TAT) stories independently."""

    test_type = TestTypeCode.TAT
    min_words_required = 8

    def evaluate_tat(self, payload: TATInput, use_ai: bool = False) -> TATEvaluatorOutput:
        result = self.evaluate(payload.session_id, payload.responses, use_ai=use_ai)
        return TATEvaluatorOutput(**result.model_dump())

    def _deterministic_interpretation(self, words: list[str]) -> str:
        return (
            "Story includes enough narrative length to examine protagonist initiative, "
            "situation framing, and outcome."
        )

    def _default_dimensions(self) -> list[str]:
        return ["initiative_and_framing", "narrative_coherence"]

    def _default_potential_olqs(self) -> list[str]:
        return ["effective_intelligence", "initiative"]
