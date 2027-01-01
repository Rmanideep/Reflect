"""JSON schemas sent to providers that support structured output."""

from __future__ import annotations

from typing import Any


EVALUATION_OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["evidence_items", "summary", "limitations", "reflection_prompts"],
    "properties": {
        "evidence_items": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": True,
                "required": ["quoted_text", "observation"],
                "properties": {
                    "ref": {"type": ["string", "integer", "null"]},
                    "response_id": {"type": ["string", "null"]},
                    "stimulus_id": {"type": ["string", "null"]},
                    "quoted_text": {"type": "string"},
                    "observation": {"type": "string"},
                    "interpretation": {"type": ["string", "null"]},
                    "recommendation": {"type": ["string", "null"]},
                    "potential_dimensions": {"type": "array", "items": {"type": "string"}},
                    "potential_olqs": {"type": "array", "items": {"type": "string"}},
                    "evidence_direction": {"type": "string"},
                    "confidence_label": {"type": "string"},
                    "alternative_interpretations": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "limitations": {"type": ["string", "null"]},
                    "is_insufficient_evidence": {"type": "boolean"},
                },
            },
        },
        "summary": {"type": "string"},
        "limitations": {"type": "string"},
        "reflection_prompts": {"type": "array", "items": {"type": "string"}},
    },
}

SYNTHESIS_OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "personality_narrative",
        "piq_contradictions",
        "cross_test_contradictions",
    ],
    "properties": {
        "personality_narrative": {"type": "string"},
        "piq_contradictions": {"type": "array", "items": {"type": "string"}},
        "cross_test_contradictions": {"type": "array", "items": {"type": "string"}},
    },
}

BOOKLET_PAGE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": True,
    "required": ["section", "items"],
    "properties": {
        "explicit_header": {"type": "boolean"},
        "section": {"type": "string"},
        "items": {
            "type": "object",
            "additionalProperties": {
                "anyOf": [
                    {"type": "string"},
                    {
                        "type": "object",
                        "additionalProperties": True,
                        "properties": {
                            "text": {"type": "string"},
                            "confidence": {"type": "number"},
                            "needs_review": {"type": "boolean"},
                            "review_reason": {"type": "string"},
                        },
                    },
                ]
            },
        },
    },
}

PIQ_FIELDS_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": True,
    "properties": {
        "education_summary": {"type": ["string", "null"]},
        "activities_and_sports": {"type": ["string", "null"]},
        "responsibilities_held": {"type": ["string", "null"]},
        "achievements": {"type": ["string", "null"]},
    },
}


def to_gemini_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Convert a JSON Schema object into Gemini's uppercase responseSchema form."""

    def convert(node: Any) -> Any:
        if isinstance(node, list):
            return [convert(item) for item in node]
        if not isinstance(node, dict):
            return node
        converted: dict[str, Any] = {}
        for key, value in node.items():
            if key in {"additionalProperties", "$schema", "title", "strict"}:
                continue
            if key == "type":
                converted["type"] = _gemini_type(value)
                continue
            if key == "anyOf":
                converted["anyOf"] = convert(value)
                continue
            converted[key] = convert(value)
        return converted

    return convert(schema)


def _gemini_type(value: Any) -> Any:
    if isinstance(value, list):
        non_null = [item for item in value if item != "null"]
        mapped = [_gemini_type(item) for item in non_null] or ["STRING"]
        if "null" in value:
            primary = mapped[0] if len(mapped) == 1 else mapped
            if isinstance(primary, list):
                return primary
            return primary
        return mapped[0] if len(mapped) == 1 else mapped
    if not isinstance(value, str):
        return value
    return {
        "object": "OBJECT",
        "array": "ARRAY",
        "string": "STRING",
        "number": "NUMBER",
        "integer": "INTEGER",
        "boolean": "BOOLEAN",
        "null": "STRING",
    }.get(value.lower(), value.upper())
