"""PDF export for an SSB Personal Interview lesson.

Free users receive only their recorded prompts and responses (no analysis,
OLQ tags, better wording, or improvement suggestions). Pro users receive the
same dossier enriched with any saved AI analysis.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.evaluation_engine.pdf_report import (
    ACCENT,
    CONTENT_W,
    INK,
    MUTED,
    _PdfBuilder,
)


def build_interview_lesson_pdf(
    *,
    unit: dict[str, Any],
    lesson: dict[str, Any],
    answers_by_qid: dict[str, dict[str, Any]],
    candidate_name: str,
    exported_at: datetime,
    include_ai: bool,
) -> bytes:
    """Render a clean printable PDF for one interview practice lesson."""
    pdf = _PdfBuilder(footer_label=f"Reflect Interview Practice - {lesson['title']}")

    pdf.draw_text(
        f"UNIT {unit['number']} | {unit['code']} | PERSONAL INTERVIEW PRACTICE",
        fontsize=8.0,
        color=ACCENT,
        fontname="hebo",
        gap_after=2.0,
    )
    pdf.draw_text(str(lesson["title"]), fontsize=17.0, color=INK, fontname="hebo", gap_after=3.0)
    pdf.draw_text(
        f"Candidate: {candidate_name}  |  Exported: {exported_at.strftime('%d %b %Y, %H:%M UTC')}",
        fontsize=9.0,
        color=MUTED,
        gap_after=4.0,
    )
    mode_label = (
        "Pro Export (includes saved AI analysis & OLQ tags)"
        if include_ai
        else "Recorded Responses Only"
    )
    pdf.draw_text(mode_label, fontsize=8.2, color=ACCENT if include_ai else MUTED, gap_after=6.0)
    pdf.draw_divider(gap_before=2.0, gap_after=10.0)

    questions: list[dict[str, Any]] = list(lesson.get("questions") or [])
    for idx, q in enumerate(questions, start=1):
        qid = str(q["id"])
        saved = answers_by_qid.get(qid) or {}
        answer_text = str(saved.get("answer_text") or "").strip()

        pdf.ensure_space(90.0)
        pdf.draw_text(f"Question {idx:02d}", fontsize=8.0, color=ACCENT, fontname="hebo", gap_after=1.5)
        pdf.draw_text(str(q["prompt"]), fontsize=10.5, color=INK, fontname="hebo", gap_after=4.0)

        pdf.draw_text("Your Response:", fontsize=8.5, color=MUTED, fontname="hebo", gap_after=2.0)
        pdf.draw_highlighted_content(
            answer_text if answer_text else "(No response recorded yet.)",
            ink_bg=(0.95, 0.96, 0.95),
            width=CONTENT_W,
            fontsize=9.5,
        )

        # Strict Pro gate: never emit OLQ tags, better wording, or suggestions for free exports
        if include_ai:
            analysis = saved.get("ai_analysis")
            if isinstance(analysis, dict):
                olqs = analysis.get("olqs") or []
                if olqs:
                    pdf.draw_text(
                        "OLQs Shown: " + ", ".join(str(o) for o in olqs),
                        fontsize=8.5,
                        color=ACCENT,
                        fontname="hebo",
                        gap_after=3.0,
                    )
                strengths = str(analysis.get("strengths") or "").strip()
                if strengths:
                    pdf.draw_text(
                        f"What Worked Well: {strengths}",
                        fontsize=8.8,
                        color=INK,
                        gap_after=3.0,
                    )
                improvements = analysis.get("improvements") or []
                if improvements:
                    pdf.draw_text("Improvements:", fontsize=8.5, color=INK, fontname="hebo", gap_after=1.5)
                    for imp in improvements:
                        pdf.draw_text(f"- {imp}", fontsize=8.6, color=INK, gap_after=1.5)
                better = str(analysis.get("better_wording") or "").strip()
                if better:
                    pdf.draw_text("Better Wording:", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=1.5)
                    pdf.draw_highlighted_content(
                        better,
                        ink_bg=(0.89, 0.95, 0.90),
                        width=CONTENT_W,
                        fontsize=9.0,
                    )

        pdf.draw_divider(gap_before=4.0, gap_after=10.0)

    return pdf.finalize()
