"""AI analysis (Pro only) and PDF export (Free + Pro) for SSB Lecturette attempts."""

from __future__ import annotations

from datetime import datetime
import json
import re
from typing import Any

from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_llm_provider, get_practice_provider
from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS, normalize_olq
from app.evaluation_engine.pdf_report import (
    ACCENT,
    CONTENT_W,
    INK,
    MUTED,
    _PdfBuilder,
)

_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Group Testing Officer (GTO) evaluating a candidate's 3-minute Lecturette talk.

Rules:
- Never invent facts the candidate did not say.
- Evaluate the real 3-part SSB Lecturette structure: Introduction (hook/definition), Body (2-3 logical dimensions with examples), and Conclusion (balanced way forward).
- Tag OLQs using ONLY the 15 official Indian Armed Forces OLQs: {", ".join(OFFICIAL_15_OLQS)}.
- Respond ONLY with valid JSON:
{{
  "olqs": ["Power of Expression", "Organizing Ability"],
  "structure": {{
    "intro": "1 crisp sentence on how strong/clear the opening was.",
    "body": "1 crisp sentence on logical flow, depth, and examples.",
    "conclusion": "1 crisp sentence on how cleanly the talk closed."
  }},
  "strengths": "1-2 sentences on what worked well.",
  "improvements": ["specific improvement 1", "specific improvement 2"],
  "better_opening": "A sharper, natural 1-2 sentence opening hook (no clichés like 'Respected GTO and my friends')."
}}"""


def analyze_lecturette_talk(
    *,
    topic_title: str,
    topic_level: str,
    speech_text: str,
    duration_seconds: int,
) -> dict[str, Any]:
    """Run AI GTO analysis on a single Lecturette talk (Pro users only)."""
    cleaned = speech_text.strip()
    if len(cleaned.split()) < 10:
        raise ValueError("Record or write at least 10 words of your talk before analyzing.")

    provider = get_practice_provider() or get_llm_provider()
    mins, secs = divmod(max(0, duration_seconds), 60)
    user_prompt = (
        f"Topic: {topic_title} ({topic_level})\n"
        f"Duration spoken: {mins}m {secs:02d}s (target: 3m 00s, warning bell at 2m 30s)\n\n"
        f"Candidate transcript / script:\n{cleaned}"
    )

    response = provider.generate_json(_SYSTEM_PROMPT, user_prompt)
    raw = re.sub(r",\s*([\]}])", r"\1", response.content.strip())
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for lecturette analysis: {exc}") from exc

    if not isinstance(parsed, dict):
        raise LLMProviderError("AI returned an unexpected non-object response.")

    olqs: list[str] = []
    for item in parsed.get("olqs") or []:
        canon = normalize_olq(str(item))
        if canon and canon not in olqs:
            olqs.append(canon)

    struct_raw = parsed.get("structure") if isinstance(parsed.get("structure"), dict) else {}
    improvements = [
        str(x).strip()
        for x in (parsed.get("improvements") if isinstance(parsed.get("improvements"), list) else [])
        if str(x).strip()
    ][:5]

    return {
        "olqs": olqs,
        "structure": {
            "intro": str(struct_raw.get("intro") or "").strip(),
            "body": str(struct_raw.get("body") or "").strip(),
            "conclusion": str(struct_raw.get("conclusion") or "").strip(),
        },
        "strengths": str(parsed.get("strengths") or "").strip(),
        "improvements": improvements,
        "better_opening": str(parsed.get("better_opening") or "").strip(),
        "model_provider": response.model_provider,
        "model_identifier": response.model_identifier,
    }


def build_lecturette_pdf(
    *,
    topic_title: str,
    topic_level: str,
    prep_notes: str,
    speech_text: str,
    duration_seconds: int,
    candidate_name: str,
    exported_at: datetime,
    include_ai: bool,
    ai_analysis: dict[str, Any] | None = None,
) -> bytes:
    """Render a clean PDF for one Lecturette attempt (AI analysis strictly Pro only)."""
    pdf = _PdfBuilder(footer_label=f"Reflect Lecturette - {topic_title}")
    mins, secs = divmod(max(0, duration_seconds), 60)

    pdf.draw_text("GTO LECTURETTE RECORD", fontsize=8.0, color=ACCENT, fontname="hebo", gap_after=2.0)
    pdf.draw_text(topic_title, fontsize=17.0, color=INK, fontname="hebo", gap_after=3.0)
    pdf.draw_text(
        f"{candidate_name}  |  {topic_level}  |  {mins}m {secs:02d}s  |  {exported_at.strftime('%d %b %Y')}",
        fontsize=9.0,
        color=MUTED,
        gap_after=4.0,
    )
    pdf.draw_text(
        "Pro Export (includes saved AI analysis)" if include_ai else "Recorded Talk Only",
        fontsize=8.2,
        color=ACCENT if include_ai else MUTED,
        gap_after=6.0,
    )
    pdf.draw_divider(gap_before=2.0, gap_after=10.0)

    if prep_notes.strip():
        pdf.draw_text("3-Minute Prep Notes", fontsize=9.0, color=MUTED, fontname="hebo", gap_after=2.0)
        pdf.draw_highlighted_content(prep_notes.strip(), ink_bg=(0.95, 0.96, 0.95), width=CONTENT_W, fontsize=9.2)
        pdf.y += 4.0

    pdf.draw_text("Your Talk / Transcript", fontsize=9.0, color=MUTED, fontname="hebo", gap_after=2.0)
    pdf.draw_highlighted_content(
        speech_text.strip() or "(No talk text recorded.)",
        ink_bg=(0.95, 0.96, 0.95),
        width=CONTENT_W,
        fontsize=9.5,
    )

    if include_ai and isinstance(ai_analysis, dict):
        pdf.draw_divider(gap_before=6.0, gap_after=8.0)
        pdf.draw_text("GTO AI Analysis (Pro)", fontsize=11.0, color=ACCENT, fontname="hebo", gap_after=4.0)

        olqs = ai_analysis.get("olqs") or []
        if olqs:
            pdf.draw_text("OLQs Shown: " + ", ".join(str(o) for o in olqs), fontsize=8.8, color=ACCENT, fontname="hebo", gap_after=4.0)

        struct = ai_analysis.get("structure") or {}
        if isinstance(struct, dict):
            rows = []
            for label, key in (("Introduction", "intro"), ("Body", "body"), ("Conclusion", "conclusion")):
                val = str(struct.get(key) or "").strip()
                if val:
                    rows.append([label, val])
            if rows:
                pdf.draw_table(["Section", "Assessment"], rows, [95.0, CONTENT_W - 95.0])

        strengths = str(ai_analysis.get("strengths") or "").strip()
        if strengths:
            pdf.draw_subheading_with_body("What Worked Well", strengths, title_size=9.5, body_size=9.0)

        improvements = ai_analysis.get("improvements") or []
        if improvements:
            pdf.draw_text("Improvements", fontsize=9.5, color=INK, fontname="hebo", gap_after=2.0)
            for imp in improvements:
                pdf.draw_text(f"- {imp}", fontsize=8.8, color=INK, gap_after=2.0)

        better_opening = str(ai_analysis.get("better_opening") or "").strip()
        if better_opening:
            pdf.draw_text("Stronger Opening Hook", fontsize=9.5, color=ACCENT, fontname="hebo", gap_after=2.0)
            pdf.draw_highlighted_content(better_opening, ink_bg=(0.89, 0.95, 0.90), width=CONTENT_W, fontsize=9.2)

    return pdf.finalize()
