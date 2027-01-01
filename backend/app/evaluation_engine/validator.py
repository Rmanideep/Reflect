import uuid

from app.evaluation_engine.quotes import recover_quote
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    EvidenceDirection,
    ResponseInput,
)


class EvidenceValidationError(ValueError):
    """Raised when an evaluation output violates evidence-first structural rules."""


def validate_evidence_items(
    responses: list[ResponseInput],
    items: list[CommonEvidenceItem],
) -> list[CommonEvidenceItem]:
    """Enforce evidence-first and uncertainty safeguards on CommonEvidenceItem list."""
    response_map: dict[uuid.UUID, ResponseInput] = {
        item.response_id: item for item in responses
    }

    validated: list[CommonEvidenceItem] = []
    for finding in items:
        source = response_map.get(finding.response_id)
        if source is None:
            raise EvidenceValidationError(
                f"CommonEvidenceItem references unknown response_id {finding.response_id}"
            )

        if not finding.is_insufficient_evidence:
            recovered = recover_quote(finding.quoted_text, source.response_text)
            if recovered:
                if recovered != finding.quoted_text:
                    finding = finding.model_copy(update={"quoted_text": recovered})
                if finding.interpretation and not finding.alternative_interpretations:
                    finding = finding.model_copy(
                        update={
                            "alternative_interpretations": [
                                "Single written response is context-dependent and does not establish a consistent trait."
                            ]
                        }
                    )
            else:
                finding = finding.model_copy(
                    update={
                        "is_insufficient_evidence": True,
                        "confidence_label": ConfidenceLabel.INSUFFICIENT_EVIDENCE,
                        "evidence_direction": EvidenceDirection.INSUFFICIENT_EVIDENCE,
                        "interpretation": None,
                        "potential_olqs": [],
                        "observation": (
                            "Cited quotation could not be verified against the candidate's original response."
                        ),
                        "alternative_interpretations": [
                            "Insufficient verifiable text to support an interpretation."
                        ],
                    }
                )

        validated.append(finding)

    return validated
