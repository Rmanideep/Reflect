"""Stage-1 PPDT random picture selection (from TAT bank) and AI evaluator (Pro only)."""

from __future__ import annotations

import json
import random
import re
from typing import Any

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_llm_provider, get_practice_provider
from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS, normalize_olq
from app.test_engine.service import normalize_candidate_gender, read_tat_catalog


def pick_random_ppdt_picture(gender: str | None) -> dict[str, Any]:
    """Select one random picture from the existing TAT catalog for the given gender."""
    norm_gender = normalize_candidate_gender(gender) or "male"
    rows = read_tat_catalog()
    active = [r for r in rows if r.get("active", "true") != "false"]
    # Separate bank for male vs female (matching gender_focus or neutral slides)
    exact = [r for r in active if r.get("gender_focus") == norm_gender]
    neutral = [r for r in active if r.get("gender_focus") == "neutral"]
    pool = exact if exact else (exact + neutral if (exact or neutral) else active)
    if not pool:
        raise ValueError("No TAT/PPDT pictures are currently available in the catalog.")
    chosen = random.choice(pool)
    return {
        "picture_id": chosen.get("filename") or "",
        "media_url": chosen["media_url"],
        "category": chosen.get("category") or "neutral",
        "gender": norm_gender,
    }


_PPDT_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Stage-1 Screening assessor evaluating a candidate's Picture Perception & Discussion Test (PPDT).

Assess the candidate's **box marking** (characters' mood `+`/`-`/`0`, sex `M`/`F`, approximate age, action line) AND **story** (100–120 words target) analytically and suggestively:
1. **Stimulus Fidelity**: Does the story genuinely fit the picture category/setting rather than forcing a pre-memorised "hero" plot?
2. **Box Marking vs. Story Alignment**: Do the marked character mood (`+`/`-`/`0`), sex, age, and action line match the protagonist and plot in the written story?
3. **20–60–20 Structure**: Past trigger (~20%), concrete Present action (~60%), realistic Future outcome (~20%).
4. **Action Over Adjectives**: Concrete steps, resource awareness, and coordination vs. empty trait labels ("brave", "determined") or wishful thinking.
5. **Believable Scale & Group Readiness**: Realistic everyday leadership and shared credit vs. lone cinematic heroics.
6. **Narration Readiness**: Provide crisp 45–60 second spoken narration guidance for the PPDT Group Discussion round.

Rules:
- Never invent facts not in the candidate's story or box marking.
- Never predict "Screened In" or "Screened Out".
- Tag EVERY genuinely demonstrated official OLQ (no cap) using ONLY: {", ".join(OFFICIAL_15_OLQS)}.
- Keep feedback concise, analytical, and suggestive — omit filler tips when the story is already strong.
- Respond ONLY with valid JSON:
{{
  "summary": "2 concise sentences on overall PPDT perception, structure, and practicality.",
  "box_alignment": "1-2 sentences checking whether mood (+/-/0), age, sex, and action line align with the written story.",
  "story_structure": "1-2 sentences on 20-60-20 pacing, concrete steps, and realism.",
  "olqs": ["OLQ Name"],
  "strengths": "1-2 concise sentences on what stood out clearly.",
  "improvements": ["specific improvement 1", "specific improvement 2"],
  "narration_tips": ["crisp tip 1 for 1-minute spoken narration", "tip 2"]
}}"""


def evaluate_ppdt_story(
    *,
    picture_category: str,
    gender: str,
    box_action: str,
    main_character: dict[str, Any],
    story_text: str,
) -> dict[str, Any]:
    cleaned_story = story_text.strip()
    if len(cleaned_story.split()) < 15:
        raise ValueError("Write a fuller PPDT story (at least 15 words) before running AI evaluation.")

    mood = str(main_character.get("mood") or "+").strip()
    sex = str(main_character.get("sex") or "").strip()
    age = str(main_character.get("age") or "").strip()
    word_count = len(cleaned_story.split())

    user_prompt = (
        f"Candidate gender bank: {gender}\n"
        f"Picture category: {picture_category}\n"
        f"Box marking — Main character: sex={sex or 'not marked'}, age={age or 'not marked'}, mood={mood}\n"
        f"Box marking — Action line: {box_action.strip() or 'Not provided'}\n"
        f"Word count: {word_count} words\n\n"
        f"Candidate's PPDT Story:\n{cleaned_story}"
    )

    provider = get_practice_provider() or get_llm_provider()
    response = provider.generate_json(_PPDT_SYSTEM_PROMPT, user_prompt)
    raw = re.sub(r",\s*([\]}])", r"\1", response.content.strip())
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for PPDT evaluation: {exc}") from exc
    if not isinstance(parsed, dict):
        raise LLMProviderError("AI returned non-object JSON for PPDT evaluation.")

    olqs: list[str] = []
    for item in parsed.get("olqs") or []:
        canon = normalize_olq(str(item))
        if canon and canon not in olqs:
            olqs.append(canon)

    return {
        "summary": str(parsed.get("summary") or "").strip(),
        "box_alignment": str(parsed.get("box_alignment") or "").strip(),
        "story_structure": str(parsed.get("story_structure") or "").strip(),
        "olqs": olqs,
        "strengths": str(parsed.get("strengths") or "").strip(),
        "improvements": [str(x).strip() for x in (parsed.get("improvements") or []) if str(x).strip()][:5],
        "narration_tips": [str(x).strip() for x in (parsed.get("narration_tips") or []) if str(x).strip()][:4],
        "word_count": word_count,
    }
