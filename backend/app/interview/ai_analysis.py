"""AI analysis for a single SSB Personal Interview answer (Pro users only)."""

from __future__ import annotations

import json
import re
from typing import Any

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_llm_provider, get_practice_provider
from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS, normalize_olq

_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) coach.
Evaluate the candidate's spoken/written answer to a single Personal Interview question honestly and constructively.

Rules:
- Never invent personal facts that the candidate did not mention.
- Tag OLQs using ONLY the 15 official Indian Armed Forces OLQs: {", ".join(OFFICIAL_15_OLQS)}.
- Keep "better_wording" natural, grounded, and concise (first person, spoken tone—never robotic coaching clichés).
- Give 2 to 4 concrete, actionable improvement points.
- Respond ONLY with valid JSON matching this exact schema:
{{
  "olqs": ["OLQ Name"],
  "strengths": "1-2 sentences on what worked well in the candidate's answer.",
  "improvements": ["specific improvement 1", "specific improvement 2"],
  "better_wording": "A sharper, natural first-person version preserving only the candidate's own facts."
}}"""


def analyze_interview_answer(
    *,
    unit_code: str,
    lesson_title: str,
    io_focus: str,
    question_prompt: str,
    answer_text: str,
) -> dict[str, Any]:
    """Run AI analysis on a single interview answer and return normalized feedback JSON."""
    cleaned = answer_text.strip()
    if len(cleaned.split()) < 4:
        raise ValueError("Write a slightly longer answer (at least 4 words) before running AI analysis.")

    provider = get_practice_provider() or get_llm_provider()
    user_prompt = (
        f"Unit: {unit_code} — {lesson_title}\n"
        f"What the IO is testing: {io_focus}\n"
        f"Question asked: {question_prompt}\n\n"
        f"Candidate's answer:\n{cleaned}"
    )

    response = provider.generate_json(_SYSTEM_PROMPT, user_prompt)
    raw_content = re.sub(r",\s*([\]}])", r"\1", response.content.strip())
    try:
        parsed = json.loads(raw_content)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for interview analysis: {exc}") from exc

    if not isinstance(parsed, dict):
        raise LLMProviderError("AI returned an unexpected non-object response.")

    raw_olqs = parsed.get("olqs") or []
    normalized_olqs: list[str] = []
    if isinstance(raw_olqs, list):
        for item in raw_olqs:
            canon = normalize_olq(str(item))
            if canon and canon not in normalized_olqs:
                normalized_olqs.append(canon)

    raw_improvements = parsed.get("improvements") or []
    improvements = [
        str(item).strip()
        for item in (raw_improvements if isinstance(raw_improvements, list) else [])
        if str(item).strip()
    ][:5]

    strengths = str(parsed.get("strengths") or "").strip()
    better_wording = str(parsed.get("better_wording") or "").strip()

    return {
        "olqs": normalized_olqs,
        "strengths": strengths,
        "improvements": improvements,
        "better_wording": better_wording,
        "model_provider": response.model_provider,
        "model_identifier": response.model_identifier,
    }
