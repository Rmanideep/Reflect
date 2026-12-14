import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.schemas import EvaluatorOutput, ResponseInput, TestTypeCode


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
    min_words_required = 3

    def evaluate_wat(self, payload: WATInput, use_ai: bool = False) -> WATEvaluatorOutput:
        result = self.evaluate(payload.session_id, payload.responses, use_ai=use_ai)
        return WATEvaluatorOutput(**result.model_dump())

    def _deterministic_interpretation(self, words: list[str]) -> str:
        return "Short association provides a complete sentence/phrase for framing review."

    def _default_dimensions(self) -> list[str]:
        return ["thought_framing", "expression_clarity"]

    def _default_potential_olqs(self) -> list[str]:
        return ["power_of_expression"]
