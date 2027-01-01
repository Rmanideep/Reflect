import json
from time import perf_counter
import uuid

from pydantic import BaseModel, Field, ValidationError, field_validator

from app.ai.json_util import parse_json_value
from app.ai.output_schemas import EVALUATION_OUTPUT_SCHEMA
from app.ai.prompts.registry import get_prompt
from app.ai.providers.base import LLMProvider, LLMProviderError
from app.ai.usage_cost import estimate_cost_usd
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvaluatorOutput,
    EvidenceDirection,
    ResponseInput,
    TestTypeCode,
)
from app.evaluation_engine.validator import validate_evidence_items


def _coerce_limitations(value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, list):
        return " ".join(str(v).strip() for v in value if str(v).strip())
    return str(value)


def _coerce_confidence(value: object) -> object:
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized == "medium":
            return "moderate"
        if normalized == "insufficient":
            return "insufficient_evidence"
        return normalized
    return value


def _coerce_evidence_direction(value: object) -> object:
    if isinstance(value, str):
        normalized = value.strip().lower().replace("-", "_").replace(" ", "_")
        mapping = {
            "positive": "constructive",
            "good": "constructive",
            "strong": "constructive",
            "favorable": "constructive",
            "negative": "needs_reflection",
            "weak": "needs_reflection",
            "concern": "needs_reflection",
            "flag": "needs_reflection",
            "needs_improvement": "needs_reflection",
            "insufficient": "insufficient_evidence",
            "empty": "insufficient_evidence",
            "skipped": "insufficient_evidence",
            "missing": "insufficient_evidence",
            "mixed": "neutral",
            "average": "neutral",
        }
        return mapping.get(normalized, normalized)
    return value


class _LLMEvidencePayload(BaseModel):
    ref: str | None = None
    response_id: str | None = None
    stimulus_id: str | None = None
    quoted_text: str = ""
    observation: str = Field(..., min_length=1)
    interpretation: str | None = None
    recommendation: str | None = None
    potential_dimensions: list[str] = Field(default_factory=list)
    potential_olqs: list[str] = Field(default_factory=list)
    evidence_direction: EvidenceDirection = EvidenceDirection.NEUTRAL
    confidence_label: ConfidenceLabel = ConfidenceLabel.INSUFFICIENT_EVIDENCE
    alternative_interpretations: list[str] = Field(default_factory=list)
    limitations: str | None = None
    is_insufficient_evidence: bool = False

    @field_validator("ref", mode="before")
    @classmethod
    def normalize_ref(cls, v: object) -> str | None:
        return None if v is None else str(v).strip()

    @field_validator("evidence_direction", mode="before")
    @classmethod
    def normalize_evidence_direction(cls, v: object) -> object:
        return _coerce_evidence_direction(v)

    @field_validator("confidence_label", mode="before")
    @classmethod
    def normalize_confidence(cls, v: object) -> object:
        return _coerce_confidence(v)

    @field_validator("limitations", mode="before")
    @classmethod
    def normalize_limitations(cls, v: object) -> str | None:
        return _coerce_limitations(v)


class _LLMTestOutputPayload(BaseModel):
    evidence_items: list[_LLMEvidencePayload] = Field(default_factory=list)
    summary: str = Field(default="Test analysis completed.", min_length=1)
    limitations: str = Field(default="Based on submitted candidate responses.", min_length=1)
    reflection_prompts: list[str] = Field(default_factory=list)

    @field_validator("summary", mode="before")
    @classmethod
    def normalize_summary(cls, v: object) -> str:
        text = _coerce_limitations(v)
        return text.strip() if text and text.strip() else "Test analysis completed."

    @field_validator("limitations", mode="before")
    @classmethod
    def normalize_limitations(cls, v: object) -> str:
        text = _coerce_limitations(v)
        return text.strip() if text and text.strip() else "Based on submitted candidate responses."


class BaseTestEvaluator:
    """Shared execution and validation scaffolding for TAT, WAT, SRT, and SDT evaluators."""

    test_type: TestTypeCode
    min_words_required: int = 5

    def __init__(
        self,
        provider: LLMProvider | None = None,
        max_retries: int = 1,
        escalation_provider: LLMProvider | None = None,
    ) -> None:
        self.provider = provider
        self.max_retries = max_retries
        self.escalation_provider = escalation_provider

    def _provider_for_attempt(self, attempt: int) -> LLMProvider:
        assert self.provider is not None
        if attempt > 0 and self.escalation_provider is not None:
            return self.escalation_provider
        return self.provider

    def evaluate(
        self,
        session_id: uuid.UUID,
        responses: list[ResponseInput],
        use_ai: bool = False,
    ) -> EvaluatorOutput:
        started = perf_counter()
        if not responses:
            return EvaluatorOutput(
                test_type=self.test_type,
                session_id=session_id,
                evidence_items=[],
                summary=f"No {self.test_type.value} responses were submitted.",
                limitations=f"Insufficient data: 0 {self.test_type.value} responses provided.",
                reflection_prompts=[
                    f"Complete at least one {self.test_type.value} exercise before requesting analysis."
                ],
                processing_duration_ms=max(1, int((perf_counter() - started) * 1000)),
            )

        if use_ai:
            if self.provider is None:
                raise LLMProviderError(
                    f"AI evaluation requested for {self.test_type.value}, but no LLMProvider was supplied."
                )
            return self._evaluate_with_ai(session_id, responses, started)

        return self._evaluate_deterministic(session_id, responses, started)

    def _evaluate_with_ai(
        self,
        session_id: uuid.UUID,
        responses: list[ResponseInput],
        started: float,
    ) -> EvaluatorOutput:
        assert self.provider is not None
        prompt = get_prompt(self.test_type.value)
        by_ref = {str(pos): r for pos, r in enumerate(responses, start=1)}
        by_id = {str(r.response_id): r for r in responses}
        # Blank answers get the same fixed reading every time, so the model is not paid to write it.
        blank_ids = {r.response_id for r in responses if not r.response_text.strip()}
        blank_items = {
            r.response_id: self._analyze_single_deterministic(r)
            for r in responses
            if r.response_id in blank_ids
        }
        if len(blank_ids) == len(responses):
            return self._evaluate_deterministic(session_id, responses, started)

        payload = []
        for ref, r in by_ref.items():
            if r.response_id in blank_ids:
                continue
            entry: dict[str, object] = {
                "ref": ref,
                "stimulus_text": r.stimulus_text,
                "response_text": r.response_text,
            }
            if r.response_duration_seconds is not None:
                entry["response_duration_seconds"] = r.response_duration_seconds
            payload.append(entry)
        blank_note = ""
        if blank_ids:
            blank_cues = [
                (r.stimulus_text or f"item {ref}").strip()[:60]
                for ref, r in by_ref.items()
                if r.response_id in blank_ids
            ]
            blank_note = (
                f"\n\n## Blank answers\n{len(blank_ids)} of {len(responses)} items were left blank "
                "and are already recorded. Do not write evidence items for them; mention them in the "
                f"summary only if the pattern matters. Blank items: {json.dumps(blank_cues, ensure_ascii=False)}"
            )
        user_prompt = (
            f"{prompt.task_prompt}\n\n"
            f"## Candidate {self.test_type.value} Responses\n"
            + "\n".join(json.dumps(entry, ensure_ascii=False) for entry in payload)
            + blank_note
        )

        last_error: Exception | None = None
        retries = 0
        billed_input_tokens = 0
        billed_output_tokens = 0
        billed_cost_usd = 0.0
        for attempt in range(self.max_retries + 1):
            provider = self._provider_for_attempt(attempt)
            try:
                raw = provider.generate_json(
                    prompt.system_prompt,
                    user_prompt,
                    json_schema=EVALUATION_OUTPUT_SCHEMA,
                )
            except LLMProviderError as exc:
                # Without a different model to try, a provider failure is final.
                if self.escalation_provider is None or provider is self.escalation_provider:
                    raise
                last_error = exc
                retries += 1
                continue
            billed_input_tokens += raw.input_tokens or 0
            billed_output_tokens += raw.output_tokens or 0
            billed_cost_usd += estimate_cost_usd(
                model=raw.model_identifier,
                input_tokens=raw.input_tokens or 0,
                output_tokens=raw.output_tokens or 0,
            )
            try:
                parsed = _LLMTestOutputPayload.model_validate(parse_json_value(raw.content))
                sources = []
                kept_items = []
                for item in parsed.evidence_items:
                    source = by_ref.get(item.ref or "") or by_id.get(item.response_id or "")
                    if source is None:
                        raise ValueError(
                            f"Evidence item points to unknown ref {item.ref!r} / response_id {item.response_id!r}"
                        )
                    if source.response_id in blank_ids:
                        continue
                    sources.append(source)
                    kept_items.append(item)
                items = [
                    CommonEvidenceItem(
                        test_type=self.test_type,
                        response_id=source.response_id,
                        stimulus_id=source.stimulus_id,
                        quoted_text=item.quoted_text,
                        observation=item.observation,
                        interpretation=item.interpretation,
                        recommendation=item.recommendation,
                        potential_dimensions=item.potential_dimensions,
                        potential_olqs=item.potential_olqs,
                        evidence_direction=item.evidence_direction,
                        confidence_label=item.confidence_label,
                        alternative_interpretations=item.alternative_interpretations,
                        limitations=item.limitations,
                        is_insufficient_evidence=item.is_insufficient_evidence,
                    )
                    for item, source in zip(kept_items, sources)
                ]
                validated = self._merge_in_response_order(
                    responses, validate_evidence_items(responses, items), blank_items
                )
                return EvaluatorOutput(
                    test_type=self.test_type,
                    session_id=session_id,
                    evidence_items=validated,
                    summary=parsed.summary,
                    limitations=parsed.limitations,
                    reflection_prompts=parsed.reflection_prompts,
                    prompt_version=prompt.version,
                    model_provider=raw.model_provider,
                    model_identifier=raw.model_identifier,
                    input_tokens=billed_input_tokens,
                    output_tokens=billed_output_tokens,
                    estimated_cost_usd=billed_cost_usd,
                    processing_duration_ms=max(1, int((perf_counter() - started) * 1000)),
                    retry_count=retries,
                )
            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                last_error = exc
                retries += 1
                if attempt >= self.max_retries:
                    break

        raise LLMProviderError(
            f"{self.test_type.value} AI output failed schema validation after {retries} attempt(s): {last_error}"
        )

    @staticmethod
    def _merge_in_response_order(
        responses: list[ResponseInput],
        model_items: list[CommonEvidenceItem],
        blank_items: dict[uuid.UUID, CommonEvidenceItem],
    ) -> list[CommonEvidenceItem]:
        if not blank_items:
            return model_items
        order = {r.response_id: pos for pos, r in enumerate(responses)}
        merged = [*model_items, *blank_items.values()]
        return sorted(merged, key=lambda item: order.get(item.response_id, len(order)))

    def _evaluate_deterministic(
        self,
        session_id: uuid.UUID,
        responses: list[ResponseInput],
        started: float,
    ) -> EvaluatorOutput:
        items = [self._analyze_single_deterministic(r) for r in responses]
        validated = validate_evidence_items(responses, items)
        sufficient = sum(1 for i in validated if not i.is_insufficient_evidence)
        return EvaluatorOutput(
            test_type=self.test_type,
            session_id=session_id,
            evidence_items=validated,
            summary=(
                f"{self.test_type.value} structural check reviewed {len(validated)} response(s); "
                f"{sufficient} contained sufficient detail for initial observation."
            ),
            limitations=self._default_limitations(responses),
            reflection_prompts=self._default_reflection_prompts(),
            prompt_version=f"{self.test_type.value.lower()}_deterministic_v1",
            model_provider="deterministic",
            model_identifier="rule_v1",
            processing_duration_ms=max(1, int((perf_counter() - started) * 1000)),
        )

    def _analyze_single_deterministic(self, item: ResponseInput) -> CommonEvidenceItem:
        cleaned = " ".join(item.response_text.split())
        words = cleaned.split(" ") if cleaned else []

        missing_stimulus_note = (
            "Original stimulus text was not provided; contextual alignment cannot be verified."
            if not item.stimulus_text
            else None
        )

        if len(words) < self.min_words_required:
            return CommonEvidenceItem(
                test_type=self.test_type,
                response_id=item.response_id,
                stimulus_id=item.stimulus_id,
                quoted_text=cleaned,
                observation=(
                    f"{self.test_type.value} response has {len(words)} word(s), below the "
                    f"minimum {self.min_words_required} words needed for structural observation."
                ),
                interpretation=None,
                recommendation="Expand your response to make the action and reasoning explicit.",
                evidence_direction=EvidenceDirection.INSUFFICIENT_EVIDENCE,
                confidence_label=ConfidenceLabel.INSUFFICIENT_EVIDENCE,
                alternative_interpretations=[
                    "Brevity may reflect time pressure or incomplete input rather than lack of intent."
                ],
                limitations=missing_stimulus_note,
                is_insufficient_evidence=True,
            )

        quote = cleaned.split(".")[0].strip() or cleaned
        if quote not in cleaned:
            quote = cleaned

        return CommonEvidenceItem(
            test_type=self.test_type,
            response_id=item.response_id,
            stimulus_id=item.stimulus_id,
            quoted_text=quote,
            observation=(
                f"Candidate wrote a {len(words)}-word {self.test_type.value} response starting with: \"{quote}\"."
            ),
            interpretation=self._deterministic_interpretation(words),
            recommendation=self._deterministic_recommendation(),
            potential_dimensions=self._default_dimensions(),
            potential_olqs=self._default_potential_olqs(),
            evidence_direction=EvidenceDirection.CONSTRUCTIVE,
            confidence_label=ConfidenceLabel.LOW,
            alternative_interpretations=[
                "A single written response is context-dependent and does not establish a stable trait."
            ],
            limitations=missing_stimulus_note,
            is_insufficient_evidence=False,
        )

    def _deterministic_interpretation(self, words: list[str]) -> str:
        return "Response provides sufficient written detail for downstream semantic review."

    def _deterministic_recommendation(self) -> str:
        return "Check that your response clearly states what happened, what action was taken, and why."

    def _default_dimensions(self) -> list[str]:
        return ["expression_clarity"]

    def _default_potential_olqs(self) -> list[str]:
        return []

    def _default_limitations(self, responses: list[ResponseInput]) -> str:
        return (
            f"Deterministic {self.test_type.value} baseline only checks structural completeness. "
            "Enable AI mode for semantic interpretation."
        )

    def _default_reflection_prompts(self) -> list[str]:
        return ["Does your response state concrete actions rather than vague intentions?"]
