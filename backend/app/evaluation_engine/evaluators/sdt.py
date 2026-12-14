import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.schemas import EvaluatorOutput, ResponseInput, TestTypeCode


class SDTInput(BaseModel):
    """Independent input schema for the SDT Evaluator."""

    session_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    responses: list[ResponseInput] = Field(default_factory=list)


class SDTEvaluatorOutput(EvaluatorOutput):
    """SDT-specific output contract."""

    test_type: TestTypeCode = TestTypeCode.SDT


class SDTEvaluator(BaseTestEvaluator):
    """Evaluates Self Description Test (SDT) reflections independently."""

    test_type = TestTypeCode.SDT
    min_words_required = 6

    def evaluate_sdt(self, payload: SDTInput, use_ai: bool = False) -> SDTEvaluatorOutput:
        result = self.evaluate(payload.session_id, payload.responses, use_ai=use_ai)
        return SDTEvaluatorOutput(**result.model_dump())

    def _deterministic_interpretation(self, words: list[str]) -> str:
        return "Self-description provides sufficient detail to check perspective consistency."

    def _default_dimensions(self) -> list[str]:
        return ["self_awareness", "internal_consistency"]

    def _default_potential_olqs(self) -> list[str]:
        return ["self_confidence"]
