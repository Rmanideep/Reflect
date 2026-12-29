"""AI analysis for a single SSB Personal Interview answer (Pro users only)."""

from __future__ import annotations

import json
import re
import secrets
from typing import Any

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import (
    get_llm_provider,
    get_piq_question_provider,
    get_practice_provider,
)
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


_SPOKEN_QUESTION_FORMAT_RULES = """Formatting & spoken-delivery rules (for live Indian English IO voice):
- Output ONLY the direct spoken question — zero titles, headings, topic labels, prefixes, quotes, bullet marks, or numbering (no "Q1.", "1)", or "Topic:").
- Speak directly in calm, dignified second person ("you", "your") like a senior Armed Forces Board President across a desk.
- No corporate HR phrasing ("Can you elaborate", "Describe a situation in which", "Tell me about a time when").
- Built for natural speech synthesis: short crisp clauses separated by commas or periods. Never use em-dashes, parentheses, slashes, markdown, or asterisks.
- Write years, scores, and counts as digits (e.g., 2023, 82%, 3 years), never spelled out as words.
- Keep one sharp question focus per line — never bundle unrelated questions in a single prompt (unless explicitly generating a CIQ).
- Ground every question in one real, verifiable detail from the candidate's PIQ; never invent facts."""


def _clean_spoken_question(raw: str) -> str:
    """Sanitize generated IO question text for clean display and neural TTS playback."""
    text = re.sub(r"\*+|`+", "", raw).strip().strip('"').strip("'")
    text = re.sub(r"^(?:q(?:uestion)?\s*\d+\s*[:.)\-]\s*|\d+\s*[.)\-:]\s*)", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^[A-Za-z][A-Za-z\s&/]{1,28}:\s+(?=[A-Z0-9\"'])", "", text)
    text = re.sub(r"\s*\([^)]*\)\s*", " ", text)
    text = re.sub(r"\s*[—–]\s*", ", ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([?.!,])", r"\1", text)
    text = re.sub(r",\s*,+", ", ", text).strip(" ,;-")
    if text and text[-1] not in ".?!":
        text += "?"
    return text


_PIQ_GEN_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) conducting a pre-interview PIQ audit.
Generate exactly 5 sharp, personalized Personal Interview questions grounded STRICTLY in the candidate's PIQ details below.

Audit priorities (mirror a real Board President / Deputy President):
- Look for **spikes and dips** (sudden grade drops, gap years, dropped sports or activities, shifting priorities).
- Check **follow-through** (probe real depth behind listed hobbies, sports, and responsibilities rather than surface claims).
- Include at least 1 question testing ownership or weaknesses grounded in their PIQ choices.
- Include at least 1 crisp multi-part CIQ-style sequence (3 to 4 linked sub-questions) to test structured recall under pressure.
- Make `follow_up` a sharp counter-question that tests honesty vs. bluffing ("Are you sure?", "Why not better?", "Give one specific example.").

{_SPOKEN_QUESTION_FORMAT_RULES}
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

    provider = get_piq_question_provider(temperature=0.7)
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
        prompt = _clean_spoken_question(str(item.get("prompt") or ""))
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


def _format_piq_lines(
    *,
    education_summary: str | None = None,
    activities_and_sports: str | None = None,
    responsibilities_held: str | None = None,
    achievements: str | None = None,
    target_entry: str | None = None,
    attempt_status: str | None = None,
) -> str:
    lines: list[str] = []
    if target_entry:
        lines.append(f"Target Entry: {target_entry}")
    if attempt_status:
        lines.append(f"Attempt Status: {attempt_status}")
    if education_summary and education_summary.strip():
        lines.append(f"Education: {education_summary.strip()}")
    if activities_and_sports and activities_and_sports.strip():
        lines.append(f"Sports & Activities: {activities_and_sports.strip()}")
    if responsibilities_held and responsibilities_held.strip():
        lines.append(f"Responsibilities Held: {responsibilities_held.strip()}")
    if achievements and achievements.strip():
        lines.append(f"Achievements: {achievements.strip()}")
    return "\n".join(lines) if lines else "No PIQ details provided."


def _parse_json_object(raw: str, context: str) -> dict[str, Any]:
    cleaned = re.sub(r",\s*([\]}])", r"\1", raw.strip())
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for {context}: {exc}") from exc
    if not isinstance(parsed, dict):
        raise LLMProviderError(f"AI returned non-object JSON for {context}.")
    return parsed


def _clean_olqs(raw: Any) -> list[str]:
    out: list[str] = []
    if isinstance(raw, list):
        for item in raw:
            canon = normalize_olq(str(item))
            if canon and canon not in out:
                out.append(canon)
    return out


_RANDOM_IO_ANGLES: list[dict[str, str]] = [
    {
        "id": "family_hometown",
        "label": "Family & Hometown",
        "focus": "Ask about parents' work, siblings, household responsibilities, hometown reality/local challenges, or financial awareness.",
    },
    {
        "id": "friends_peers",
        "label": "Friends & Peer Relations",
        "focus": "Ask about their closest friend, genuine flaws of that friend, handling a disagreement, or who they confide in under stress.",
    },
    {
        "id": "academic_track",
        "label": "Education & Academic Decisions",
        "focus": "Ask about stream/branch choice, any score dip or spike, favourite vs least favourite teacher and why, gap years, or backup career plan.",
    },
    {
        "id": "sports_stamina",
        "label": "Sports & Physical Grit",
        "focus": "Ask about rules/tactics/positions in a sport they play, a tough loss or injury, training consistency, or team vs individual discipline.",
    },
    {
        "id": "hobbies_depth",
        "label": "Hobbies & Intellectual Depth",
        "focus": "Drill into exact specifics of a hobby or free-time pursuit (last book read, technique, consistency, what changed their thinking).",
    },
    {
        "id": "responsibility_leadership",
        "label": "Positions of Responsibility",
        "focus": "Ask for one concrete incident where they had to lead, delegate, resolve conflict, or take ownership of a mistake in a group.",
    },
    {
        "id": "daily_routine",
        "label": "Daily Routine & Discipline",
        "focus": "Ask how an ordinary weekday differs from a weekend, how they split sleep/study/fitness/screen time, and one habit they struggle to fix.",
    },
    {
        "id": "failures_setbacks",
        "label": "Failures & Accountability",
        "focus": "Ask about a real personal failure, missed goal, or past rejection — focus on what they owned vs blamed and what changed afterwards.",
    },
    {
        "id": "defence_motivation",
        "label": "Defence Motivation & Service",
        "focus": "Ask why the Armed Forces over their civilian alternative, what junior-officer life actually demands, or specifics of their target entry/service.",
    },
    {
        "id": "situational_dilemma",
        "label": "Situational & Moral Dilemma",
        "focus": "Pose a realistic short ethical, loyalty-vs-rules, or resource-constraint dilemma drawn from college, hostel, sports, or family life.",
    },
    {
        "id": "self_awareness",
        "label": "Self-Awareness & Composure",
        "focus": "Ask about specific criticism they recently received from family/teachers/peers, what irritates them, or a claimed strength backed by real proof.",
    },
    {
        "id": "current_surroundings",
        "label": "Awareness & Surroundings",
        "focus": "Ask about one major national/geopolitical/economic issue, or a sharp observation about their college/city/state and a practical view on it.",
    },
]

_PROBING_TECHNIQUES: list[dict[str, str]] = [
    {
        "id": "granularity_drill",
        "label": "Granularity Drill",
        "instruction": "Drill into concrete, verifiable specifics (names, numbers, timeline, exact role, or how-it-worked mechanics) instead of broad claims.",
    },
    {
        "id": "consistency_check",
        "label": "Cross-Contextual Consistency",
        "instruction": "Connect two different areas of their life/PIQ (e.g., academics vs leadership, hobby vs routine, ambition vs backup) and test consistency.",
    },
    {
        "id": "attribution_shift",
        "label": "Ownership & Attribution",
        "instruction": "Test whether they own lapses and outcomes personally rather than crediting luck or blaming teachers, peers, or circumstances.",
    },
    {
        "id": "hypothetical_stress",
        "label": "Hypothetical Stress Test",
        "instruction": "Use a crisp 'what if' trade-off grounded in their real background (distance, pressure, family needs, conflicting duties) to test emotional maturity.",
    },
    {
        "id": "priority_tradeoff",
        "label": "Direct Choice & Trade-off",
        "instruction": "Force a clear, practical choice between two competing priorities or values and ask them to justify it concisely.",
    },
]

_STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "to", "of", "in", "on",
    "for", "and", "or", "with", "at", "by", "from", "as", "that", "this", "it",
    "you", "your", "me", "my", "about", "tell", "what", "why", "how", "when",
    "where", "who", "which", "do", "did", "does", "can", "could", "would", "have",
    "has", "had", "if", "one", "most", "really", "give",
}


def _tokenize_question(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z0-9]+", text.lower())
        if len(tok) > 2 and tok not in _STOPWORDS
    }


def _is_too_similar(candidate: str, previous: list[str], threshold: float = 0.50) -> bool:
    cand_norm = re.sub(r"\s+", " ", candidate.strip().lower())
    cand_toks = _tokenize_question(candidate)
    if not cand_toks:
        return False
    for prev in previous:
        prev_norm = re.sub(r"\s+", " ", prev.strip().lower())
        if cand_norm == prev_norm:
            return True
        prev_toks = _tokenize_question(prev)
        if not prev_toks:
            continue
        overlap = len(cand_toks & prev_toks) / len(cand_toks | prev_toks)
        if overlap >= threshold:
            return True
    return False


def _pick_fresh_angle(
    rng: secrets.SystemRandom,
    excluded_stages: list[str],
    used_ids: set[str],
) -> dict[str, str]:
    excluded_lower = {s.strip().lower() for s in excluded_stages if s and s.strip()}
    fresh = [
        a
        for a in _RANDOM_IO_ANGLES
        if a["id"] not in used_ids
        and a["id"].lower() not in excluded_lower
        and a["label"].lower() not in excluded_lower
    ]
    if not fresh:
        fresh = [a for a in _RANDOM_IO_ANGLES if a["id"] not in used_ids] or _RANDOM_IO_ANGLES
    return rng.choice(fresh)


_RANDOM_PACING_MODES: list[dict[str, str]] = [
    {
        "label": "Warm & Conversational (Easy)",
        "guidance": "Keep it approachable, relaxed, and easy to answer — no trick or pressure tone. Aim for a comfortable medium length of 18 to 34 words.",
    },
    {
        "label": "Warm & Conversational (Easy)",
        "guidance": "Ask naturally about their day-to-day experience or background in a calm, friendly way. Target 16 to 30 words.",
    },
    {
        "label": "Balanced & Thoughtful (Medium)",
        "guidance": "Ask a clear, steady, medium-length question (22 to 38 words) that connects a couple of real details from their life without sounding confrontational.",
    },
    {
        "label": "Balanced & Thoughtful (Medium)",
        "guidance": "Invite an honest, practical explanation in a composed tone. Keep it medium length, around 20 to 35 words.",
    },
    {
        "label": "Focused & Probing (Firm)",
        "guidance": "Keep it crisp, direct, and challenging (12 to 24 words) to test clarity under light pressure.",
    },
]

_RANDOM_OPEN_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO).
Ask ONE natural, conversational Personal Interview question grounded in the candidate's PIQ (or a realistic general SSB angle if PIQ is sparse).
Strictly follow the MANDATORY FOCUS CATEGORY, TONE & LENGTH, and PROBING STYLE given in the user message.
Not every question needs to be tough — real SSB interviews mix warm everyday questions, medium-length conversational questions, and occasional sharp probes.
{_SPOKEN_QUESTION_FORMAT_RULES}
- NEVER repeat, paraphrase, or ask about the exact same hook or detail as any question in the DO NOT REPEAT list.
Respond ONLY with valid JSON:
{{
  "prompt": "Single natural spoken IO question...",
  "stage": "Short category label matching the focus",
  "olqs": ["OLQ Name"]
}}
Allowed OLQs: {", ".join(OFFICIAL_15_OLQS)}."""


def generate_random_opening_question(
    *,
    education_summary: str | None,
    activities_and_sports: str | None,
    responsibilities_held: str | None,
    achievements: str | None,
    target_entry: str | None = None,
    attempt_status: str | None = None,
    exclude_questions: list[str] | None = None,
    exclude_stages: list[str] | None = None,
) -> dict[str, Any]:
    piq_text = _format_piq_lines(
        education_summary=education_summary,
        activities_and_sports=activities_and_sports,
        responsibilities_held=responsibilities_held,
        achievements=achievements,
        target_entry=target_entry,
        attempt_status=attempt_status,
    )
    rng = secrets.SystemRandom()
    prev_qs = [q.strip() for q in (exclude_questions or []) if q and q.strip()]
    prev_stages = [s.strip() for s in (exclude_stages or []) if s and s.strip()]
    provider = get_piq_question_provider(temperature=0.85)

    used_angle_ids: set[str] = set()
    best_result: dict[str, Any] | None = None

    for attempt in range(2):
        angle = _pick_fresh_angle(rng, prev_stages, used_angle_ids)
        used_angle_ids.add(angle["id"])
        technique = rng.choice(_PROBING_TECHNIQUES)
        pacing = rng.choice(_RANDOM_PACING_MODES)
        nonce = secrets.token_hex(3)

        avoid_block = (
            "\n\nDO NOT REPEAT or paraphrase any of these previously asked questions:\n"
            + "\n".join(f"- {q}" for q in prev_qs[-25:])
            if prev_qs
            else ""
        )
        retry_note = (
            "\n\nIMPORTANT: Your previous draft was too close to an earlier question. Pick a completely different detail and phrasing."
            if attempt > 0
            else ""
        )
        user_prompt = (
            f"Candidate PIQ:\n{piq_text}\n\n"
            f"MANDATORY FOCUS CATEGORY: {angle['label']}\n"
            f"Focus guidance: {angle['focus']}\n"
            f"TONE & LENGTH: {pacing['label']} — {pacing['guidance']}\n"
            f"PROBING STYLE: {technique['label']} — {technique['instruction']}\n"
            f"Variety nonce: {nonce}"
            f"{avoid_block}"
            f"{retry_note}\n\n"
            f"Generate ONE fresh SSB opening question strictly within '{angle['label']}'."
        )
        response = provider.generate_json(_RANDOM_OPEN_PROMPT, user_prompt)
        parsed = _parse_json_object(response.content, "random opening question")
        prompt = _clean_spoken_question(str(parsed.get("prompt") or ""))
        if not prompt:
            raise LLMProviderError("AI returned an empty opening question.")

        candidate = {
            "prompt": prompt,
            "stage": angle["label"],
            "angle_id": angle["id"],
            "olqs": _clean_olqs(parsed.get("olqs")),
        }
        best_result = candidate
        if not _is_too_similar(prompt, prev_qs):
            return candidate

    assert best_result is not None
    return best_result


_RANDOM_FOLLOWUP_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO).
Given the candidate's PIQ and the conversation so far, ask ONE natural follow-up question RIGHT ON THE SPOT based directly on what the candidate just said (their last answer + question).
Match a realistic board conversation: Turn 1 follow-up can stay approachable and medium-length (18 to 32 words); later follow-ups can dig a little deeper while staying respectful and calm.
Apply the PROBING TECHNIQUE specified in the user message:
- Granularity Drill: ask for concrete specifics, numbers, dates, or mechanics.
- Cross-Contextual Consistency: test how their answer squares with another PIQ claim/area.
- Ownership & Attribution: probe personal accountability vs blaming luck, peers, or circumstances.
- Hypothetical Stress Test: introduce a realistic pressure trade-off grounded in their real life.
- Direct Choice & Trade-off: force a clear choice between two competing duties or values.
{_SPOKEN_QUESTION_FORMAT_RULES}
- Target length: 16 to 34 words.
- Never repeat or paraphrase any earlier question.
Respond ONLY with valid JSON:
{{
  "prompt": "Direct IO follow-up question...",
  "probe_reason": "Short note on what this follow-up tests (shown after submission).",
  "olqs": ["OLQ Name"]
}}
Allowed OLQs: {", ".join(OFFICIAL_15_OLQS)}."""


def generate_adaptive_followup(
    *,
    turns: list[dict[str, str]],
    education_summary: str | None,
    activities_and_sports: str | None,
    responsibilities_held: str | None,
    achievements: str | None,
    target_entry: str | None = None,
    attempt_status: str | None = None,
    exclude_questions: list[str] | None = None,
) -> dict[str, Any]:
    if not turns:
        raise ValueError("At least one answered turn is required to generate a follow-up.")
    piq_text = _format_piq_lines(
        education_summary=education_summary,
        activities_and_sports=activities_and_sports,
        responsibilities_held=responsibilities_held,
        achievements=achievements,
        target_entry=target_entry,
        attempt_status=attempt_status,
    )
    history = "\n\n".join(
        f"Turn {idx}:\nIO: {t.get('question', '').strip()}\nCandidate: {t.get('answer', '').strip()}"
        for idx, t in enumerate(turns, start=1)
    )
    turn_idx = len(turns)
    technique_order = [
        _PROBING_TECHNIQUES[0],  # Turn 1 follow-up: Granularity Drill
        _PROBING_TECHNIQUES[1] if turn_idx % 2 == 0 else _PROBING_TECHNIQUES[2],
        _PROBING_TECHNIQUES[3],  # Final follow-up: Hypothetical Stress Test
    ]
    technique = technique_order[min(turn_idx - 1, len(technique_order) - 1)]
    rng = secrets.SystemRandom()
    if turn_idx == 2:
        technique = rng.choice([_PROBING_TECHNIQUES[1], _PROBING_TECHNIQUES[2], _PROBING_TECHNIQUES[4]])
    elif turn_idx >= 3:
        technique = rng.choice([_PROBING_TECHNIQUES[3], _PROBING_TECHNIQUES[4]])

    avoid_qs = [t.get("question", "").strip() for t in turns if t.get("question")]
    avoid_qs.extend(q.strip() for q in (exclude_questions or []) if q and q.strip())
    avoid_block = (
        "\n\nDO NOT repeat or paraphrase:\n" + "\n".join(f"- {q}" for q in avoid_qs[-20:])
        if avoid_qs
        else ""
    )

    provider = get_piq_question_provider(temperature=0.7)
    response = provider.generate_json(
        _RANDOM_FOLLOWUP_PROMPT,
        f"Candidate PIQ:\n{piq_text}\n\nConversation so far:\n{history}\n\n"
        f"PROBING TECHNIQUE FOR FOLLOW-UP #{turn_idx}: {technique['label']} — {technique['instruction']}\n"
        f"Variety nonce: {secrets.token_hex(3)}"
        f"{avoid_block}\n\n"
        f"Ask follow-up question #{turn_idx}.",
    )
    parsed = _parse_json_object(response.content, "adaptive follow-up")
    prompt = _clean_spoken_question(str(parsed.get("prompt") or ""))
    if not prompt:
        raise LLMProviderError("AI returned an empty follow-up question.")
    return {
        "prompt": prompt,
        "probe_reason": str(parsed.get("probe_reason") or technique["label"]).strip(),
        "olqs": _clean_olqs(parsed.get("olqs")),
    }


_RANDOM_EVAL_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) coach.
Evaluate this complete 4-turn mock interview sequence (1 opening question + 3 live follow-ups) analytically and suggestively.
Assess: Ownership vs. blame-shifting, depth of follow-through, honesty under counter-questioning, composure/clarity, and any IO red flags (bluffing, excuses, memorised clichés, disguised brags, ignorance of immediate surroundings).
Tag EVERY genuinely demonstrated official OLQ (no cap) from: {", ".join(OFFICIAL_15_OLQS)}.
Never predict SSB recommendation or rejection.
Respond ONLY with valid JSON:
{{
  "summary": "2-3 concise sentences summarizing how the candidate handled the probing sequence.",
  "olqs": ["OLQ Name"],
  "strengths": "1-2 concise sentences on what held up well.",
  "red_flags": ["Only genuine red flags observed, or empty list"],
  "improvements": ["specific actionable improvement 1", "specific actionable improvement 2"],
  "better_wording": "One brief natural example showing how to tighten the weakest answer using only the candidate's facts."
}}"""


def evaluate_random_session(
    *,
    turns: list[dict[str, str]],
    education_summary: str | None = None,
    activities_and_sports: str | None = None,
    responsibilities_held: str | None = None,
    achievements: str | None = None,
) -> dict[str, Any]:
    if not turns:
        raise ValueError("No interview turns to evaluate.")
    piq_text = _format_piq_lines(
        education_summary=education_summary,
        activities_and_sports=activities_and_sports,
        responsibilities_held=responsibilities_held,
        achievements=achievements,
    )
    history = "\n\n".join(
        f"Turn {idx}:\nIO: {t.get('question', '').strip()}\nCandidate: {t.get('answer', '').strip()}"
        for idx, t in enumerate(turns, start=1)
    )
    provider = get_practice_provider() or get_llm_provider()
    response = provider.generate_json(
        _RANDOM_EVAL_PROMPT,
        f"Candidate PIQ:\n{piq_text}\n\nCompleted Q&A:\n{history}",
    )
    parsed = _parse_json_object(response.content, "random session evaluation")
    return {
        "summary": str(parsed.get("summary") or "").strip(),
        "olqs": _clean_olqs(parsed.get("olqs")),
        "strengths": str(parsed.get("strengths") or "").strip(),
        "red_flags": [str(x).strip() for x in (parsed.get("red_flags") or []) if str(x).strip()][:5],
        "improvements": [str(x).strip() for x in (parsed.get("improvements") or []) if str(x).strip()][:5],
        "better_wording": str(parsed.get("better_wording") or "").strip(),
    }


_CIQ_GEN_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) conducting a real rapid-fire Comprehensive Information Questionnaire (CIQ).
Generate a linked, spoken sequence of 10 to 12 concise questions grounded in the candidate's PIQ — flowing naturally from academics to family, friends, hobbies, sports, responsibilities, and daily routine.
{_SPOKEN_QUESTION_FORMAT_RULES}
- Target length per question: 8 to 18 words (crisp rapid-fire pace).
- Sequence order: move logically from academics, to family, to close friends, to hobbies and sports, to responsibilities, to daily routine.
- Respond ONLY with valid JSON:
{{
  "title": "Short title",
  "questions": [
    {{"index": 1, "topic": "Academic track", "text": "Short spoken question 1?"}},
    {{"index": 2, "topic": "Favorite subject", "text": "Short spoken question 2?"}}
  ],
  "dictation_script": "One smooth, authoritative spoken paragraph asking all questions in exact order, addressed directly to the candidate (no numbering spoken aloud, natural pauses with commas and periods)."
}}"""


def generate_ciq_sequence(
    *,
    education_summary: str | None,
    activities_and_sports: str | None,
    responsibilities_held: str | None,
    achievements: str | None,
    target_entry: str | None = None,
    attempt_status: str | None = None,
) -> dict[str, Any]:
    piq_text = _format_piq_lines(
        education_summary=education_summary,
        activities_and_sports=activities_and_sports,
        responsibilities_held=responsibilities_held,
        achievements=achievements,
        target_entry=target_entry,
        attempt_status=attempt_status,
    )
    provider = get_piq_question_provider(temperature=0.65)
    response = provider.generate_json(
        _CIQ_GEN_PROMPT,
        f"Candidate PIQ:\n{piq_text}\n\nGenerate a 12-question rapid-fire CIQ sequence.",
    )
    parsed = _parse_json_object(response.content, "CIQ sequence")
    raw_qs = parsed.get("questions") or []
    questions: list[dict[str, Any]] = []
    for i, q in enumerate(raw_qs[:15], start=1):
        if isinstance(q, dict) and str(q.get("text") or "").strip():
            cleaned_q = _clean_spoken_question(str(q.get("text") or ""))
            if cleaned_q:
                questions.append(
                    {
                        "index": i,
                        "topic": str(q.get("topic") or f"Point {i}").strip(),
                        "text": cleaned_q,
                    }
                )
    if len(questions) < 6:
        raise LLMProviderError("AI did not generate enough CIQ questions. Please try again.")
    dictation_script = str(parsed.get("dictation_script") or "").strip()
    if not dictation_script:
        dictation_script = "Listen carefully and answer in order. " + " ".join(q["text"] for q in questions)
    return {
        "title": str(parsed.get("title") or "Rapid-Fire CIQ Sequence").strip(),
        "questions": questions,
        "dictation_script": dictation_script,
    }


_CIQ_EVAL_PROMPT = f"""You are a senior Indian Armed Forces SSB Interviewing Officer (IO) evaluating a candidate's response to a rapid-fire CIQ sequence.
Compare the candidate's answer carefully against the EXACT numbered list of CIQ questions asked:
1. Check **order of answers** (did they answer sequentially, jump around, or mix points?).
2. List **answered_indices** (question numbers genuinely addressed).
3. List **missed_indices** (question numbers completely omitted, skipped, or dodged).
4. Evaluate quality, honesty, ownership, and clarity (watch for fluff, clichés, excuses, or superficial answers).
5. Generate **EXACTLY 5 sharp follow-up questions** targeting the missed/omitted questions first, then the weakest/vaguest answers.
6. Tag EVERY genuinely demonstrated official OLQ (no cap) from: {", ".join(OFFICIAL_15_OLQS)}.
Never predict SSB recommendation or rejection.
Respond ONLY with valid JSON:
{{
  "order_status": "in_order | mostly_in_order | out_of_order",
  "order_feedback": "1-2 sentences explaining how well the candidate maintained sequence and structure.",
  "answered_indices": [1, 2],
  "missed_indices": [3, 4],
  "summary": "2 concise sentences on recall, composure, and depth.",
  "olqs": ["OLQ Name"],
  "strengths": "1-2 concise sentences on what was handled well.",
  "improvements": ["specific improvement 1", "specific improvement 2"],
  "followups": [
    {{"index": 1, "based_on": "Missed Q3 / Vague answer on Q5", "prompt": "Sharp IO follow-up question..."}}
  ]
}}"""


def evaluate_ciq_response(
    *,
    questions: list[dict[str, Any]],
    answer_text: str,
) -> dict[str, Any]:
    cleaned = answer_text.strip()
    if len(cleaned.split()) < 4:
        raise ValueError("Please provide a fuller response before evaluating your CIQ.")
    q_lines = "\n".join(
        f"{q.get('index', i)}. [{q.get('topic', 'General')}] {q.get('text', '')}"
        for i, q in enumerate(questions, start=1)
    )
    provider = get_practice_provider() or get_llm_provider()
    response = provider.generate_json(
        _CIQ_EVAL_PROMPT,
        f"CIQ Questions Asked (in exact order):\n{q_lines}\n\nCandidate's Response:\n{cleaned}",
    )
    parsed = _parse_json_object(response.content, "CIQ evaluation")
    valid_indices = {int(q.get("index", i)) for i, q in enumerate(questions, start=1)}
    answered = sorted(
        {int(x) for x in (parsed.get("answered_indices") or []) if str(x).isdigit() and int(x) in valid_indices}
    )
    missed = sorted(
        {int(x) for x in (parsed.get("missed_indices") or []) if str(x).isdigit() and int(x) in valid_indices}
    )
    if not missed and valid_indices - set(answered):
        missed = sorted(valid_indices - set(answered))

    followups: list[dict[str, Any]] = []
    for idx, f in enumerate((parsed.get("followups") or [])[:5], start=1):
        if isinstance(f, dict) and str(f.get("prompt") or "").strip():
            followups.append(
                {
                    "index": idx,
                    "based_on": str(f.get("based_on") or "CIQ follow-up").strip(),
                    "prompt": str(f.get("prompt") or "").strip(),
                }
            )

    q_map = {int(q.get("index", i)): q for i, q in enumerate(questions, start=1)}
    return {
        "order_status": str(parsed.get("order_status") or "mostly_in_order").strip(),
        "order_feedback": str(parsed.get("order_feedback") or "").strip(),
        "answered_indices": answered,
        "missed_questions": [q_map[i] for i in missed if i in q_map],
        "summary": str(parsed.get("summary") or "").strip(),
        "olqs": _clean_olqs(parsed.get("olqs")),
        "strengths": str(parsed.get("strengths") or "").strip(),
        "improvements": [str(x).strip() for x in (parsed.get("improvements") or []) if str(x).strip()][:5],
        "followups": followups,
    }
