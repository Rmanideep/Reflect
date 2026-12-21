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


_PIQ_GEN_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO).
Generate exactly 5 sharp, personalized Personal Interview questions grounded STRICTLY in the candidate's PIQ details below.

Rules:
- Reference specific facts, education, sports, responsibilities, or achievements actually listed in the PIQ.
- Never invent facts, colleges, jobs, or awards not present in the PIQ.
- Include at least 1 question probing strengths/weaknesses grounded in their PIQ choices and 1 situational/depth follow-up.
- Tag each question with 1 to 2 OLQs from: {", ".join(OFFICIAL_15_OLQS)}.
- Respond ONLY with valid JSON:
{{
  "questions": [
    {{
      "prompt": "Personalized IO question...",
      "olqs": ["OLQ Name"],
      "follow_up": "Likely probing follow-up...",
      "checklist": ["check 1", "check 2", "check 3"]
    }}
  ]
}}"""


def generate_piq_questions(
    *,
    education_summary: str | None,
    activities_and_sports: str | None,
    responsibilities_held: str | None,
    achievements: str | None,
    target_entry: str | None = None,
    attempt_status: str | None = None,
) -> list[dict[str, Any]]:
    """Generate 5 personalized IO interview questions from a candidate's PIQ (Pro only)."""
    piq_lines: list[str] = []
    if target_entry:
        piq_lines.append(f"Target Entry: {target_entry}")
    if attempt_status:
        piq_lines.append(f"Attempt Status: {attempt_status}")
    if education_summary and education_summary.strip():
        piq_lines.append(f"Education: {education_summary.strip()}")
    if activities_and_sports and activities_and_sports.strip():
        piq_lines.append(f"Sports & Activities: {activities_and_sports.strip()}")
    if responsibilities_held and responsibilities_held.strip():
        piq_lines.append(f"Responsibilities Held: {responsibilities_held.strip()}")
    if achievements and achievements.strip():
        piq_lines.append(f"Achievements: {achievements.strip()}")

    if not piq_lines:
        raise ValueError("Add your PIQ details in My Profile before generating personalized questions.")

    provider = get_practice_provider() or get_llm_provider()
    user_prompt = "Candidate PIQ Profile:\n" + "\n".join(piq_lines)
    response = provider.generate_json(_PIQ_GEN_SYSTEM_PROMPT, user_prompt)
    raw_content = re.sub(r",\s*([\]}])", r"\1", response.content.strip())
    try:
        parsed = json.loads(raw_content)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for PIQ questions: {exc}") from exc

    raw_qs = parsed.get("questions") if isinstance(parsed, dict) else None
    if not isinstance(raw_qs, list) or not raw_qs:
        raise LLMProviderError("AI did not return any personalized PIQ questions.")

    questions: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_qs[:5], start=1):
        if not isinstance(item, dict):
            continue
        prompt = str(item.get("prompt") or "").strip()
        if not prompt:
            continue
        olqs: list[str] = []
        for raw_olq in item.get("olqs") or []:
            canon = normalize_olq(str(raw_olq))
            if canon and canon not in olqs:
                olqs.append(canon)
        checklist = [
            str(c).strip()
            for c in (item.get("checklist") or [])
            if str(c).strip()
        ][:3]
        if not checklist:
            checklist = [
                "Matches exact details on your PIQ form",
                "Uses a specific personal example",
                "Clear, calm spoken tone",
            ]
        questions.append(
            {
                "id": f"piq-personal-q{idx}",
                "prompt": prompt,
                "olqs": olqs[:2],
                "audience": "all",
                "follow_up": str(item.get("follow_up") or "Can you give one concrete example?").strip(),
                "checklist": checklist,
            }
        )

    if not questions:
        raise LLMProviderError("AI returned empty personalized PIQ questions.")
    return questions
