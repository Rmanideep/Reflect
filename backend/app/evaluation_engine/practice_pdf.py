"""Short PDF export of one Pro practice analysis."""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pymupdf

from app.evaluation_engine.pdf_report import (
    ACCENT,
    CONTENT_W,
    HIGHLIGHT_INK,
    INK,
    MARGIN_X,
    MUTED,
    RED_INK,
    _PdfBuilder,
)

TEST_NAMES = {
    "TAT": "Thematic Apperception Test",
    "WAT": "Word Association Test",
    "SRT": "Situation Reaction Test",
    "SDT": "Self Description Test",
}


def build_practice_pdf(
    result: dict[str, Any],
    candidate_name: str,
    created_at: datetime,
) -> bytes:
    test_type = str(result.get("test_type") or "")
    set_number = result.get("set_number")
    title = f"{test_type} practice" + (f" - Set {set_number}" if set_number else "")
    pdf = _PdfBuilder(footer_label=f"Reflect {title}")

    pdf.draw_text("REFLECT PRACTICE ANALYSIS", fontsize=8.0, color=ACCENT, fontname="hebo", gap_after=2.0)
    pdf.draw_text(f"{TEST_NAMES.get(test_type, test_type)} - {title}", fontsize=16.0, fontname="hebo", gap_after=3.0)
    pdf.draw_text(
        f"{candidate_name}  |  {created_at.strftime('%d %b %Y')}  |  "
        f"{result.get('attempted', 0)} of {result.get('total', 0)} answered",
        fontsize=9.0,
        color=MUTED,
        gap_after=8.0,
    )
    counts = result.get("counts") or {}
    pdf.draw_table(
        ["Green (practical)", "Yellow (ordinary)", "Red (needs work)"],
        [[str(counts.get("green", 0)), str(counts.get("yellow", 0)), str(counts.get("red", 0))]],
        [CONTENT_W / 3] * 3,
    )
    if result.get("summary"):
        pdf.draw_subheading_with_body("Summary", str(result["summary"]))

    flags = result.get("flags") or []
    if flags:
        pdf.draw_section_heading("Flags", "What to fix first", min_follow_space=40.0)
        for flag in flags:
            items = flag.get("items") or []
            suffix = f" (items {', '.join(str(i) for i in items[:12])})" if items else ""
            pdf.draw_text(
                f"{flag.get('title', '')}: {flag.get('detail', '')}{suffix}",
                color=RED_INK if flag.get("severity") == "red" else INK,
                gap_after=3.0,
            )

    improvements = result.get("improvements") or []
    if improvements:
        pdf.draw_section_heading("Improvements", "How to improve", min_follow_space=40.0)
        for idx, note in enumerate(improvements, start=1):
            pdf.draw_text(f"{idx}. {note}", gap_after=3.0)

    recurrence = result.get("olq_recurrence") or []
    if recurrence:
        pdf.draw_section_heading("OLQ recurrence", "Qualities your answers showed")
        pdf.draw_olq_expression_bar_chart(
            [
                {
                    "olq": r.get("olq"),
                    "constructive_count": r.get("ticked", 0),
                    "needs_reflection_count": r.get("needs_work", 0),
                }
                for r in recurrence
            ]
        )
        missing = result.get("olqs_not_seen") or []
        if missing:
            pdf.draw_text("Not seen in this set: " + ", ".join(missing), fontsize=8.5, color=MUTED)

    pdf.draw_section_heading("Highlighted answers", "Your answers, marked")
    legend_entries = [
        ("green", "Practical:", "A practical action, or a WAT thought that shows what you would do."),
        ("yellow", "Neutral:", "A scene, a fact, a generic line, or a dictionary meaning."),
        ("red", "Needs work:", "The line avoids the situation, turns negative, or was left blank."),
    ]
    pdf.ensure_space(len(legend_entries) * 16.0 + 10.0)
    box_size = 9.0
    for color_key_leg, leg_label, leg_desc in legend_entries:
        fill_rgb, border_rgb, _ = HIGHLIGHT_INK[color_key_leg]
        swatch = pymupdf.Rect(MARGIN_X, pdf.y + 1.5, MARGIN_X + box_size, pdf.y + 1.5 + box_size)
        pdf.page.draw_rect(swatch, color=border_rgb, fill=fill_rgb, width=0.8)
        label_x = MARGIN_X + box_size + 7.0
        pdf.page.insert_text(
            pymupdf.Point(label_x, pdf.y + 9.2),
            leg_label,
            fontsize=8.8,
            fontname="hebo",
            color=border_rgb,
        )
        desc_x = label_x + pymupdf.get_text_length(leg_label, fontname="hebo", fontsize=8.8) + 4.0
        pdf.page.insert_text(
            pymupdf.Point(desc_x, pdf.y + 9.2),
            leg_desc,
            fontsize=8.8,
            fontname="helv",
            color=INK,
        )
        pdf.y += 15.0
    pdf.y += 6.0

    improve_label = "Suggestion:" if test_type in {"WAT", "SRT"} else "Improvement:"
    for h in result.get("highlights") or []:
        stimulus = str(h.get("stimulus_text") or "")
        sentences = [(s.get("text", ""), s.get("color", "yellow")) for s in h.get("sentences") or []]
        est_height = 24.0
        if sentences:
            total_chars = sum(len(t) for t, _ in sentences)
            est_height += max(18.0, (total_chars / 85.0) * 13.5 + 8.0)
        if h.get("olqs"):
            est_height += 14.0
        if h.get("observation"):
            est_height += max(14.0, (len(str(h["observation"])) / 95.0) * 12.0 + 4.0)
        if h.get("improvement"):
            est_height += max(14.0, (len(str(h["improvement"])) / 95.0) * 12.0 + 4.0)
        pdf.ensure_space(min(est_height + 10.0, 260.0))

        pdf.draw_text(
            f"{h.get('sequence')}. {stimulus}",
            fontsize=9.5,
            fontname="hebo",
            gap_after=2.0,
        )
        if sentences:
            pdf.draw_marked_sentences(sentences)
        if h.get("olqs"):
            pdf.draw_text("OLQs: " + ", ".join(h["olqs"]), fontsize=8.5, color=ACCENT, gap_after=2.0)
        if h.get("observation"):
            pdf.draw_text(f"Analysis: {h['observation']}", fontsize=8.5, color=INK, gap_after=2.0)
        if h.get("improvement"):
            pdf.draw_text(f"{improve_label} {h['improvement']}", fontsize=8.5, color=MUTED, gap_after=6.0)
        else:
            pdf.y += 4.0
    return pdf.finalize()
