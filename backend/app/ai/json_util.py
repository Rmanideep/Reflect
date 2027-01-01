"""Shared helpers for cleaning and parsing model JSON replies."""

from __future__ import annotations

import json
import re
from typing import Any


_TRAILING_COMMA = re.compile(r",\s*([\]}])")


def strip_code_fence(text: str) -> str:
    """Remove a surrounding markdown fence if the model wrapped its JSON."""
    stripped = text.strip()
    if not stripped.startswith("```"):
        return stripped
    lines = stripped.splitlines()
    if lines and lines[0].startswith("```"):
        lines = lines[1:]
    if lines and lines[-1].strip() == "```":
        lines = lines[:-1]
    return "\n".join(lines).strip()


def parse_json_value(raw: str) -> Any:
    """Parse model JSON, tolerating code fences and trailing commas."""
    cleaned = _TRAILING_COMMA.sub(r"\1", strip_code_fence(raw))
    return json.loads(cleaned)


def parse_json_object(raw: str, context: str = "model reply") -> dict[str, Any]:
    """Parse a JSON object or raise ValueError with a short context label."""
    try:
        parsed = parse_json_value(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON for {context}: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValueError(f"Expected a JSON object for {context}.")
    return parsed
