import uuid

from pydantic import BaseModel, Field

from app.evaluation_engine.cross_test import CrossTestAnalysisResult
from app.evaluation_engine.schemas import CommonEvidenceItem, ResponseInput
from app.evaluation_engine.quotes import recover_quote

FORBIDDEN_CLAIM_PHRASES = (
    "olq score",
    "selection probability",
    "guaranteed selection",
    "will be recommended",
    "personality diagnosis",
    "clinical disorder",
)


class FlaggedEvidence(BaseModel):
    """Finding challenged by the Critical Review Agent."""

    evidence_id: uuid.UUID
    reason: str
    severity: str = "warning"


class CriticalReviewResult(BaseModel):
    """Verification & challenge report produced before final Report Generation."""

    approved_evidence_ids: list[uuid.UUID] = Field(default_factory=list)
    flagged_evidence: list[FlaggedEvidence] = Field(default_factory=list)
    overinterpretation_warnings: list[str] = Field(default_factory=list)
    missing_alternative_explanations: list[uuid.UUID] = Field(default_factory=list)
    review_passed: bool = True


class CriticalReviewAgent:
    """Challenges unsupported conclusions, verifies quotes, and guards against overinterpretation."""

    def review(
        self,
        evidence_items: list[CommonEvidenceItem],
        responses_by_id: dict[uuid.UUID, ResponseInput],
        cross_test: CrossTestAnalysisResult,
    ) -> CriticalReviewResult:
        approved_ids: list[uuid.UUID] = []
        flagged: list[FlaggedEvidence] = []
        overinterpretation_warnings: list[str] = []
        missing_alt: list[uuid.UUID] = []

        for item in evidence_items:
            source = responses_by_id.get(item.response_id)
            if source is None:
                flagged.append(
                    FlaggedEvidence(
                        evidence_id=item.evidence_id,
                        reason="Evidence references a response_id not present in the submitted session.",
                        severity="error",
                    )
                )
                continue

            if not item.is_insufficient_evidence:
                recovered = recover_quote(item.quoted_text, source.response_text)
                if recovered is None:
                    flagged.append(
                        FlaggedEvidence(
                            evidence_id=item.evidence_id,
                            reason="Quoted text could not be verified verbatim in candidate response.",
                            severity="error",
                        )
                    )
                    continue

                combined_text = f"{item.observation} {item.interpretation or ''}".lower()
                for phrase in FORBIDDEN_CLAIM_PHRASES:
                    if phrase in combined_text:
                        overinterpretation_warnings.append(
                            f"Evidence {item.evidence_id} contains disallowed claim language: '{phrase}'."
                        )

                if item.interpretation and not item.alternative_interpretations:
                    missing_alt.append(item.evidence_id)

            approved_ids.append(item.evidence_id)

        if len(cross_test.test_types_covered) < 2 and cross_test.convergences:
            overinterpretation_warnings.append(
                "Cross-test convergence claimed despite fewer than two completed test types."
            )

        review_passed = not any(f.severity == "error" for f in flagged) and not overinterpretation_warnings
        return CriticalReviewResult(
            approved_evidence_ids=approved_ids,
            flagged_evidence=flagged,
            overinterpretation_warnings=overinterpretation_warnings,
            missing_alternative_explanations=missing_alt,
            review_passed=review_passed,
        )
