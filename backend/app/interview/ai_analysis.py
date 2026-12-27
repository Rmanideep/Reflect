"""AI analysis for a single SSB Personal Interview answer (Pro users only)."""

from __future__ import annotations

import json
import re
from typing import Any

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_llm_provider, get_practice_provider
from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS, normalize_olq

_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) coach.
Evaluate the candidate's spoken/written answer to a Personal Interview question the way a real Board President / Deputy President evaluates it — honestly, analytically, and suggestively.

What the IO actually tests (6 stages):
1. Warm-Up & Journey (observation, composure, planning, ease of communication)
2. Education & Academic Track (responsibility, accountability for dips, peer bonds)
3. Family & Upbringing (emotional maturity, gratitude, conflict handling, financial sense)
4. Extracurriculars & Daily Routine (initiative, teamwork, genuine follow-through vs. resume padding)
5. Situational & Stress Probes (speed of decision, honesty under pressure, self-awareness)
6. General Awareness & Service Knowledge (curiosity, alertness, clarity of motivation & backup plan)

6 core behaviors to assess:
- Ownership vs. Blame-Shifting (own lapses objectively vs. blaming teachers, luck, or teammates)
- Depth of Follow-Through (concrete steps and genuine engagement vs. surface-level claims)
- Honesty Under Counter-Questioning (steady, admits gaps vs. bluffing)
- Structured Recall / CIQ Handling (addresses every part of multi-part questions calmly in order)
- Relationship Quality (respect, empathy, and maturity when discussing parents, teachers, friends, rivals)
- Composure & Clarity (direct, calm, non-defensive expression)

Watch for these 5 IO red flags (flag them constructively with how to fix them):
- Bluffing or fabricating facts, stats, hobbies, or achievements
- Excuses and victimhood (blaming others/circumstances for setbacks)
- Memorised "officer" clichés (rehearsed coaching answers that collapse under follow-up)
- Inability to accept flaws (claiming no weaknesses or disguised brags like "I work too hard")
- Ignorance of immediate surroundings (degree subjects, hometown issues, or own journey)

Rules:
- Never invent personal facts that the candidate did not mention.
- Never predict SSB recommendation or rejection (IO is the independent "MIND" assessment triangulated with Psych and GTO at the Board Conference).
- Tag EVERY official OLQ genuinely demonstrated using ONLY: {", ".join(OFFICIAL_15_OLQS)} (no upper limit per answer).
- Keep "better_wording" natural, grounded, and concise (first person, spoken tone — never robotic coaching clichés).
- Give 2 to 4 concrete, actionable improvement points; if the answer is already strong and grounded, keep improvements minimal.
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


_PIQ_GEN_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) conducting a pre-interview PIQ audit.
Generate exactly 5 sharp, personalized Personal Interview questions grounded STRICTLY in the candidate's PIQ details below.

Audit priorities (mirror a real Board President / Deputy President):
- Look for **spikes and dips** (sudden grade drops, gap years, dropped sports/activities, shifting priorities).
- Check **follow-through** (probe real depth behind listed hobbies, sports, and responsibilities rather than surface claims).
- Include at least 1 question testing ownership/accountability or weaknesses grounded in their PIQ choices.
- Include at least 1 multi-part CIQ-style sequence (3–4 linked sub-questions) to test structured recall under pressure.
- Make `follow_up` a sharp counter-question that tests honesty vs. bluffing ("Are you sure?", "Why didn't you do better?", "Give one specific example").

Rules:
- Reference specific facts, education, sports, responsibilities, or achievements actually listed in the PIQ.
- Never invent facts, colleges, jobs, or awards not present in the PIQ.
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
