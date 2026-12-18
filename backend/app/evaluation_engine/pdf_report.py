from __future__ import annotations

from datetime import datetime
import math
from pathlib import Path
from typing import Any

import pymupdf

from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS
from app.evaluation_engine.marking import (
    LENGTH_MINIMUMS,
    advice_for_response,
    length_summary,
    paint_sentences,
    thought_mark,
    word_count,
)

BACKEND_ROOT = Path(__file__).resolve().parents[2]
TAT_MEDIA_DIR = BACKEND_ROOT / "data" / "annotated" / "tat"

PAGE_W = 595.0
PAGE_H = 842.0
MARGIN_X = 42.0
MARGIN_TOP = 44.0
MARGIN_BOTTOM = 44.0
CONTENT_W = PAGE_W - 2 * MARGIN_X

INK = (0.10, 0.12, 0.15)
MUTED = (0.40, 0.44, 0.49)
ACCENT = (0.08, 0.42, 0.28)
RED_INK = (0.68, 0.12, 0.12)
LINE = (0.84, 0.86, 0.89)
TABLE_HEADER_BG = (0.94, 0.96, 0.95)
ROW_ALT_BG = (0.98, 0.98, 0.98)

HIGHLIGHT_INK: dict[str, tuple[tuple[float, float, float], tuple[float, float, float], str]] = {
    "green": ((0.78, 0.96, 0.85), (0.05, 0.45, 0.25), "Green - Constructive / OLQ"),
    "yellow": ((0.99, 0.93, 0.68), (0.58, 0.40, 0.02), "Yellow - Neutral"),
    "red": ((0.99, 0.80, 0.80), (0.68, 0.12, 0.12), "Red - Area of Concern"),
}

SECTION_ORDER = ("TAT", "WAT", "SRT", "SDT")
SECTION_TITLES = {
    "TAT": "1. Thematic Apperception Test (TAT)",
    "WAT": "2. Word Association Test (WAT)",
    "SRT": "3. Situation Reaction Test (SRT)",
    "SDT": "4. Self Description Test (SDT)",
}

# One daily habit for a quality this set did not show clearly. Shown only for those qualities.
OLQ_HABITS: dict[str, str] = {
    "Effective Intelligence": "Once a day, solve one real snag in front of you before you ask someone else to decide.",
    "Reasoning Ability": "Before you act, say in one sentence what is actually happening and what limit you are working under.",
    "Organizing Ability": "When a group task starts, write the order of jobs and give one job to each person.",
    "Power of Expression": "Say the point in three short sentences: what you saw, what you did, and how it ended.",
    "Social Adaptability": "In a new group, listen to one person fully before you give your view.",
    "Cooperation": "Take one shared job that is not the most visible, and finish it with the group.",
    "Sense of Responsibility": "When something in your charge is unfinished, close it the same day or tell the person who is waiting.",
    "Initiative": "When a group pauses, be the one who names the next step and starts it.",
    "Self-Confidence": "Speak the correction or the answer in the first minute, including when someone is upset.",
    "Speed of Decision": "On a small choice, pick a workable option quickly and stay with it.",
    "Ability to Influence the Group": "Offer one clear plan, ask each person for a view, and then start.",
    "Liveliness": "Keep one daily physical slot, and meet a setback by returning to the task.",
    "Determination": "Finish one hard block of work even after it becomes dull.",
    "Courage": "Stay with the difficult moment and take the first useful step instead of leaving.",
    "Stamina": "Keep a steady run or practice, and do a short writing task after you are tired.",
}


SSB_FOUR_FACTORS: list[tuple[str, tuple[str, ...]]] = [
    (
        "Factor I: Planning & Organizing",
        ("Effective Intelligence", "Reasoning Ability", "Organizing Ability", "Power of Expression"),
    ),
    (
        "Factor II: Social Adjustment",
        ("Social Adaptability", "Cooperation", "Sense of Responsibility"),
    ),
    (
        "Factor III: Social Effectiveness",
        ("Initiative", "Self-Confidence", "Speed of Decision", "Ability to Influence the Group", "Liveliness"),
    ),
    (
        "Factor IV: Dynamic",
        ("Determination", "Courage", "Stamina"),
    ),
]


def _ascii_safe(text: str) -> str:
    return (
        text.replace("\u2014", " - ")
        .replace("\u2013", "-")
        .replace("\u00b7", "|")
        .replace("\u2022", "-")
        .replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
    )


def theme_rating(color: str, words: int) -> str:
    if words == 0:
        return "Not written"
    if color == "green" and words >= 100:
        return "Strong"
    if color == "green":
        return "Fair"
    if color == "yellow":
        return "Ordinary"
    return "Weak"


def short_answer_notes(highlights: list[dict[str, Any]]) -> list[str]:
    """Advice for answers that are shorter than the useful length for that test."""
    notes: list[str] = []
    seen: dict[str, int] = {}
    for item in highlights:
        test = str(item.get("test_type") or "").upper()
        minimum = LENGTH_MINIMUMS.get(test)
        if minimum is None:
            continue
        text = str(item.get("response_text") or "")
        count = word_count(text)
        if count >= minimum:
            continue
        seen[test] = seen.get(test, 0) + 1
        label = {"TAT": "Picture", "WAT": "Word", "SRT": "Situation"}.get(test, test)
        cue = str(item.get("stimulus_text") or "").split("[")[0].strip()
        if test == "TAT" or len(cue) > 60:
            cue = f"{label} {seen[test]}"
        elif test == "WAT":
            cue = cue or f"Word {seen[test]}"
        notes.append(f"{test} {cue}: {count} word{'s' if count != 1 else ''}.")
    return notes


def _build_personality_paragraph(
    recurring_olqs: list[dict[str, Any]],
    constructive_count: int,
    neutral_count: int,
    flagged_count: int,
    skipped_count: int,
    contradictions: list[str],
    candidate_name: str = "",
) -> str:
    total = constructive_count + neutral_count + flagged_count
    calling = candidate_name.split()[-1] if candidate_name.strip() else "This candidate"
    top_olqs = [
        str(o.get("olq", ""))
        for o in recurring_olqs
        if o.get("olq")
        and int(o.get("constructive_count", 0)) >= 2
        and len(o.get("test_types") or []) >= 2
    ][:4]
    olq_phrase = (
        f"Recurring qualities observed across tests include {', '.join(top_olqs)}."
        if top_olqs
        else "Limited recurring OLQ patterns were observed across the submitted responses."
    )
    balance_phrase = (
        f"Out of {total} evaluated responses across the dossier, {constructive_count} showed constructive, "
        f"action-oriented officer-like behaviour, {neutral_count} were neutral or routine, and {flagged_count} "
        f"were flagged as areas of concern (including {skipped_count} skipped item(s))."
    )
    if contradictions:
        consistency_phrase = (
            f"Cross-test comparison identified {len(contradictions)} area(s) of mixed or conflicting consistency "
            "between scenarios, which indicates that while constructive intent is present, execution under stress "
            "or unfamiliar situations becomes hesitant."
        )
    else:
        consistency_phrase = ""
    return " ".join(
        part for part in (
            f"{calling}'s writing is the basis of this review.",
            balance_phrase,
            olq_phrase,
            consistency_phrase,
        ) if part
    )


def _build_positives_paragraph(
    candidate_name: str,
    constructive_items: list[dict[str, Any]],
    exhibited_list: list[str],
) -> str:
    name = candidate_name or "The candidate"
    if not constructive_items:
        return "None of the answers in this set showed a clear practical action."
    tests_seen = sorted({str(b.get("test_type") or "") for b in constructive_items if b.get("test_type")})
    test_scope = ", ".join(tests_seen) if tests_seen else "multiple tests"
    olq_note = (
        f" The qualities that surfaced most consistently include {', '.join(exhibited_list[:6])}."
        if exhibited_list
        else ""
    )
    sample_obs = [
        str(b.get("observation") or "").strip().rstrip(".")
        for b in constructive_items
        if str(b.get("observation") or "").strip()
    ][:2]
    obs_sentence = (
        f" Key observed strengths include: {'; '.join(sample_obs)}."
        if sample_obs
        else ""
    )
    return (
        f"You wrote {len(constructive_items)} response(s) in {test_scope} where your words show a clear action."
        f"{olq_note}{obs_sentence}"
    )


def _build_concerns_paragraph(
    candidate_name: str,
    contradictions: list[str],
    skipped_flags: list[dict[str, Any]],
    duplicate_word_checks: list[dict[str, Any]],
    flagged_items: list[dict[str, Any]],
    wat_attempted: int = 0,
    wat_total: int = 0,
    srt_attempted: int = 0,
    srt_total: int = 0,
) -> str:
    name = candidate_name or "The candidate"
    para1: list[str] = []
    if flagged_items:
        flagged_tests = sorted({str(b.get("test_type") or "") for b in flagged_items if b.get("test_type")})
        sample_issues = [
            str(b.get("observation") or "").strip().rstrip(".")
            for b in flagged_items
            if str(b.get("observation") or "").strip()
        ][:2]
        issue_note = f" Specifically: {'; '.join(sample_issues)}." if sample_issues else ""
        para1.append(
            f"{len(flagged_items)} response(s) across {', '.join(flagged_tests) or 'the dossier'} were flagged as areas of concern "
            f"due to stimulus mismatch, passive/hesitant framing, or incomplete practical follow-through.{issue_note}"
        )
    if contradictions:
        shown = " ".join(str(c).strip() for c in contradictions[:2] if str(c).strip())
        para1.append(
            f"{len(contradictions)} place(s) where one part of the dossier does not match another. {shown}"
        )

    para2: list[str] = []
    pacing_notes: list[str] = []
    if wat_total > 0 and (wat_attempted < wat_total or wat_attempted < 10):
        pacing_notes.append(f"WAT ({wat_attempted}/{wat_total} attempted)")
    if srt_total > 0 and (srt_attempted < srt_total or srt_attempted < 10):
        pacing_notes.append(f"SRT ({srt_attempted}/{srt_total} attempted)")
    if skipped_flags:
        blanks = [
            str(item.get("stimulus_text") or "").split("[")[0].strip()
            for item in skipped_flags
            if str(item.get("stimulus_text") or "").strip()
        ][:4]
        listed = f": {'; '.join(blanks)}" if blanks else ""
        para2.append(f"{len(skipped_flags)} item(s) were left blank{listed}.")
    if pacing_notes:
        para2.append(f"Written counts: {', '.join(pacing_notes)}.")
    if duplicate_word_checks:
        repeated = [
            str(item.get("word") or "").strip()
            for item in duplicate_word_checks
            if str(item.get("word") or "").strip()
        ][:4]
        if repeated:
            para2.append(f"The same word came up more than once: {', '.join(repeated)}.")
    if not para1 and not para2:
        return "No answer in this set was flagged, left blank, or in conflict with another answer."
    blocks = []
    if para1:
        blocks.append(" ".join(para1))
    if para2:
        blocks.append(" ".join(para2))
    return "\n\n".join(blocks)


class _PdfBuilder:
    def __init__(self) -> None:
        self.doc = pymupdf.open()
        self.page = self.doc.new_page(width=PAGE_W, height=PAGE_H)
        self.y = MARGIN_TOP
        self.anchors: dict[str, tuple[int, float]] = {}
        self.pending_links: list[tuple[int, pymupdf.Rect, str]] = []

    def new_page(self) -> None:
        self.page = self.doc.new_page(width=PAGE_W, height=PAGE_H)
        self.y = MARGIN_TOP

    def ensure_space(self, needed: float) -> None:
        if self.y + needed > PAGE_H - MARGIN_BOTTOM:
            self.new_page()

    def measure_height(self, text: str, width: float, fontsize: float, line_height: float = 1.38) -> float:
        if not text:
            return 0.0
        avg_char_w = fontsize * 0.51
        chars_per_line = max(12, int(width / avg_char_w))
        total_lines = 0
        for raw_line in _ascii_safe(text).splitlines() or [""]:
            words = raw_line.split()
            if not words:
                total_lines += 1
                continue
            cur = 0
            lines_here = 1
            for w in words:
                add = len(w) + (1 if cur > 0 else 0)
                if cur + add > chars_per_line:
                    lines_here += 1
                    cur = len(w)
                else:
                    cur += add
            total_lines += lines_here
        return total_lines * fontsize * line_height + 4.0

    def draw_text(
        self,
        text: str,
        x: float = MARGIN_X,
        width: float = CONTENT_W,
        fontsize: float = 9.5,
        color: tuple[float, float, float] = INK,
        fontname: str = "helv",
        gap_after: float = 4.0,
        link: str | None = None,
    ) -> None:
        safe = _ascii_safe(text)
        h = self.measure_height(safe, width, fontsize)
        self.ensure_space(h)
        rect = pymupdf.Rect(x, self.y, x + width, self.y + h + 8.0)
        draw_color = ACCENT if link else color
        self.page.insert_textbox(rect, safe, fontsize=fontsize, fontname=fontname, color=draw_color, align=0)
        if link:
            text_w = pymupdf.get_text_length(safe, fontname=fontname, fontsize=fontsize)
            underline_y = self.y + h + 1.0
            self.page.draw_line(
                pymupdf.Point(x, underline_y),
                pymupdf.Point(x + text_w, underline_y),
                color=ACCENT,
                width=0.6,
            )
            self.pending_links.append((self.page.number, pymupdf.Rect(x, self.y, x + text_w, self.y + h + 4.0), link))
        self.y += h + gap_after

    def mark_anchor(self, key: str) -> None:
        self.anchors[key] = (self.page.number, self.y)

    def draw_divider(self, gap_before: float = 4.0, gap_after: float = 8.0) -> None:
        self.y += gap_before
        self.ensure_space(gap_after + 2.0)
        self.page.draw_line(
            pymupdf.Point(MARGIN_X, self.y),
            pymupdf.Point(PAGE_W - MARGIN_X, self.y),
            color=LINE,
            width=0.6,
        )
        self.y += gap_after

    def draw_section_heading(self, eyebrow: str, heading: str, min_follow_space: float = 90.0) -> None:
        self.ensure_space(44.0 + min_follow_space)
        self.draw_text(eyebrow.upper(), fontsize=8.0, color=ACCENT, fontname="hebo", gap_after=2.0)
        self.draw_text(heading, fontsize=14.0, color=INK, fontname="hebo", gap_after=3.0)
        self.draw_divider(gap_before=2.0, gap_after=10.0)

    def draw_subheading_with_body(
        self,
        title: str,
        body: str,
        title_color: tuple[float, float, float] = ACCENT,
        title_size: float = 10.5,
        body_size: float = 9.2,
        gap_after: float = 7.0,
    ) -> None:
        """Keep a subheading glued to its following paragraph so it never orphans at the bottom of a page."""
        th = self.measure_height(title, CONTENT_W, title_size)
        bh = self.measure_height(body, CONTENT_W, body_size)
        self.ensure_space(th + min(bh, 120.0) + 12.0)
        self.draw_text(title, fontsize=title_size, color=title_color, fontname="hebo", gap_after=3.0)
        self.draw_text(body, fontsize=body_size, color=INK, gap_after=gap_after)

    def draw_table(
        self,
        headers: list[str],
        rows: list[list[str]],
        col_widths: list[float],
        row_h: float = 22.0,
    ) -> None:
        def _row_height(cells: list[str]) -> float:
            needed = max(
                (self.measure_height(c, cw - 14.0, 8.5, line_height=1.45) for c, cw in zip(cells, col_widths)),
                default=row_h,
            )
            return max(row_h, needed + 10.0)

        all_rows = [headers] + rows
        total_table_h = sum(_row_height(r) for r in all_rows) + 12.0
        usable_page_h = PAGE_H - MARGIN_TOP - MARGIN_BOTTOM
        if total_table_h <= usable_page_h:
            self.ensure_space(total_table_h)
        else:
            self.ensure_space(_row_height(headers) + 40.0)

        def _draw_row(cells: list[str], bg: tuple[float, float, float] | None, bold: bool) -> None:
            rh = _row_height(cells)
            self.ensure_space(rh + 2.0)
            x = MARGIN_X
            rect_full = pymupdf.Rect(MARGIN_X, self.y, MARGIN_X + sum(col_widths), self.y + rh)
            if bg:
                self.page.draw_rect(rect_full, color=LINE, fill=bg, width=0.5)
            else:
                self.page.draw_rect(rect_full, color=LINE, width=0.5)
            for cell, cw in zip(cells, col_widths):
                crect = pymupdf.Rect(x + 5.0, self.y + 5.0, x + cw - 4.0, self.y + rh - 2.0)
                self.page.insert_textbox(
                    crect,
                    _ascii_safe(cell),
                    fontsize=8.3,
                    fontname="hebo" if bold else "helv",
                    color=INK,
                    align=0,
                )
                x += cw
            self.y += rh

        _draw_row(headers, TABLE_HEADER_BG, bold=True)
        for idx, r in enumerate(rows):
            _draw_row(r, ROW_ALT_BG if idx % 2 == 1 else None, bold=False)
        self.y += 10.0

    def draw_highlighted_content(
        self,
        text: str,
        ink_bg: tuple[float, float, float],
        x: float = MARGIN_X,
        width: float = CONTENT_W,
        fontsize: float = 9.5,
    ) -> None:
        safe = _ascii_safe(text)
        h = self.measure_height(safe, width - 12.0, fontsize)
        box_h = h + 8.0
        self.ensure_space(box_h + 4.0)
        rect = pymupdf.Rect(x, self.y, x + width, self.y + box_h)
        self.page.draw_rect(rect, color=ink_bg, fill=ink_bg, width=0)
        trect = pymupdf.Rect(x + 6.0, self.y + 4.0, x + width - 6.0, self.y + box_h + 4.0)
        self.page.insert_textbox(trect, safe, fontsize=fontsize, fontname="helv", color=INK, align=0)
        self.y += box_h + 5.0

    def draw_marked_sentences(self, sentences: list[tuple[str, str]]) -> None:
        """Keep the answer as one paragraph, with each sentence highlighted in place."""
        import html

        spans = []
        for sentence, color_key in sentences:
            kind = {"green": "g", "red": "r"}.get(color_key, "y")
            spans.append(f'<span class="{kind}">{html.escape(_ascii_safe(sentence))}</span>')
        body = "<p>" + " ".join(spans) + "</p>"
        css = (
            "p{font-family:helvetica;font-size:10.5pt;line-height:1.45;margin:0}"
            "span.g{background-color:#c8efd4}"
            "span.y{background-color:#f8e7a0}"
            "span.r{background-color:#f6c9c9}"
        )
        self.ensure_space(28.0)
        bottom = PAGE_H - MARGIN_BOTTOM
        rect = pymupdf.Rect(MARGIN_X, self.y, MARGIN_X + CONTENT_W, bottom)
        try:
            spare, _scale = self.page.insert_htmlbox(rect, body, css=css)
            used = max(18.0, (bottom - self.y) - float(spare))
            self.y += used + 6.0
        except Exception:
            for sentence, color_key in sentences:
                ink_bg, _badge, _label = HIGHLIGHT_INK.get(color_key, HIGHLIGHT_INK["yellow"])
                self.draw_highlighted_content(sentence, ink_bg=ink_bg, fontsize=9.2)

    def draw_response_with_marker(
        self,
        full_response: str,
        quoted_text: str,
        ink_bg: tuple[float, float, float],
        badge_col: tuple[float, float, float],
    ) -> None:
        """Highlight the entire candidate response with Green / Yellow / Red marker ink."""
        full_clean = (full_response or "[Skipped]").strip()
        self.draw_highlighted_content(full_clean, ink_bg=ink_bg, fontsize=9.5)

    def draw_olq_spider_chart(self, recurring_olqs: list[dict[str, Any]]) -> None:
        """Draw a large, cleanly aligned 15-axis Spider/Radar chart of Strong OLQ exhibitions."""
        chart_h = 335.0
        self.ensure_space(chart_h + 32.0)
        self.draw_text(
            "Strong OLQ Exhibitions Spider Profile",
            fontsize=11.0,
            color=ACCENT,
            fontname="hebo",
            gap_after=2.0,
        )
        self.draw_text(
            "Plots verified Strong (action-proven) exhibitions per Officer-Like Quality across the assessment.",
            fontsize=8.5,
            color=MUTED,
            gap_after=6.0,
        )
        cx = PAGE_W / 2.0
        cy = self.y + 158.0
        radius = 112.0

        lookup = {str(o.get("olq", "")): o for o in recurring_olqs}
        scores: list[int] = []
        for olq_name in OFFICIAL_15_OLQS:
            entry = lookup.get(olq_name)
            scores.append(int(entry.get("constructive_count", 0)) if entry else 0)

        max_val = max(4, max(scores) if scores else 4)
        n = len(OFFICIAL_15_OLQS)

        # Concentric grid rings (25%, 50%, 75%, 100%)
        for frac in (0.25, 0.5, 0.75, 1.0):
            pts = []
            for i in range(n):
                ang = -math.pi / 2 + (2 * math.pi * i / n)
                pts.append(pymupdf.Point(cx + radius * frac * math.cos(ang), cy + radius * frac * math.sin(ang)))
            pts.append(pts[0])
            self.page.draw_polyline(pts, color=LINE, width=0.6 if frac == 1.0 else 0.45)

        # Spokes & properly aligned outer labels
        short_labels = {
            "Effective Intelligence": "Eff. Intelligence",
            "Reasoning Ability": "Reasoning",
            "Organizing Ability": "Organizing",
            "Power of Expression": "Expression",
            "Social Adaptability": "Social Adapt.",
            "Cooperation": "Cooperation",
            "Sense of Responsibility": "Responsibility",
            "Initiative": "Initiative",
            "Self-Confidence": "Self-Confid.",
            "Speed of Decision": "Speed of Dec.",
            "Ability to Influence the Group": "Influence Grp",
            "Liveliness": "Liveliness",
            "Determination": "Determination",
            "Courage": "Courage",
            "Stamina": "Stamina",
        }
        poly_pts: list[pymupdf.Point] = []
        for i, olq_name in enumerate(OFFICIAL_15_OLQS):
            ang = -math.pi / 2 + (2 * math.pi * i / n)
            cos_a, sin_a = math.cos(ang), math.sin(ang)
            self.page.draw_line(
                pymupdf.Point(cx, cy),
                pymupdf.Point(cx + radius * cos_a, cy + radius * sin_a),
                color=LINE,
                width=0.5,
            )
            frac = min(1.0, scores[i] / float(max_val))
            poly_pts.append(pymupdf.Point(cx + radius * frac * cos_a, cy + radius * frac * sin_a))

            # Directional label alignment so labels never overlap spokes or each other
            lbl = f"{short_labels.get(olq_name, olq_name)} ({scores[i]})"
            lx = cx + (radius + 14.0) * cos_a
            ly = cy + (radius + 16.0) * sin_a
            if cos_a > 0.12:
                lrect = pymupdf.Rect(lx, ly - 7.0, lx + 98.0, ly + 9.0)
                align = 0
            elif cos_a < -0.12:
                lrect = pymupdf.Rect(lx - 98.0, ly - 7.0, lx, ly + 9.0)
                align = 2
            else:
                lrect = pymupdf.Rect(lx - 60.0, ly - 7.0, lx + 60.0, ly + 9.0)
                align = 1
            self.page.insert_textbox(
                lrect,
                lbl,
                fontsize=8.0,
                fontname="hebo" if scores[i] > 0 else "helv",
                color=ACCENT if scores[i] > 0 else MUTED,
                align=align,
            )

        poly_pts.append(poly_pts[0])
        self.page.draw_polyline(poly_pts, color=ACCENT, fill=(0.82, 0.90, 0.84), width=1.6)
        for pt in poly_pts[:-1]:
            self.page.draw_circle(pt, 2.6, color=ACCENT, fill=ACCENT)

        self.y += chart_h

    def draw_olq_expression_bar_chart(self, recurring_olqs: list[dict[str, Any]]) -> None:
        """Draw a horizontal 15-OLQ bar graph highlighting overly vs. under-expressed qualities."""
        row_h = 16.5
        chart_h = len(OFFICIAL_15_OLQS) * row_h + 44.0
        self.ensure_space(chart_h + 24.0)
        self.draw_text(
            "15 OLQ Expression Profile (Overly Expressed vs. Under-Expressed)",
            fontsize=10.5,
            color=ACCENT,
            fontname="hebo",
            gap_after=2.0,
        )
        self.draw_text(
            "Green = Strong (action-proven)   |   Red = Needs Work / Flagged",
            fontsize=8.2,
            color=MUTED,
            gap_after=6.0,
        )

        lookup = {str(o.get("olq", "")): o for o in recurring_olqs}
        items = []
        max_val = 4
        for olq_name in OFFICIAL_15_OLQS:
            entry = lookup.get(olq_name, {})
            pos = int(entry.get("constructive_count", 0))
            neg = int(entry.get("needs_reflection_count", 0))
            max_val = max(max_val, pos, neg)
            items.append((olq_name, pos, neg))

        label_x = MARGIN_X
        label_w = 135.0
        bar_x = MARGIN_X + label_w + 8.0
        bar_max_w = CONTENT_W - label_w - 58.0

        y_cur = self.y
        for olq_name, pos, neg in items:
            lbl_rect = pymupdf.Rect(label_x, y_cur, label_x + label_w, y_cur + row_h)
            self.page.insert_textbox(lbl_rect, olq_name, fontsize=8.0, fontname="helv", color=INK, align=0)

            # Track background
            track_rect = pymupdf.Rect(bar_x, y_cur + 2.5, bar_x + bar_max_w, y_cur + 12.5)
            self.page.draw_rect(track_rect, color=None, fill=(0.95, 0.96, 0.95))

            if pos > 0:
                w_pos = max(4.0, (pos / float(max_val)) * bar_max_w)
                self.page.draw_rect(
                    pymupdf.Rect(bar_x, y_cur + 2.5, bar_x + w_pos, y_cur + 7.5),
                    color=None,
                    fill=ACCENT,
                )
            if neg > 0:
                w_neg = max(4.0, (neg / float(max_val)) * bar_max_w)
                self.page.draw_rect(
                    pymupdf.Rect(bar_x, y_cur + 8.0, bar_x + w_neg, y_cur + 12.5),
                    color=None,
                    fill=RED_INK,
                )

            val_rect = pymupdf.Rect(bar_x + bar_max_w + 6.0, y_cur, MARGIN_X + CONTENT_W, y_cur + row_h)
            self.page.insert_textbox(
                val_rect,
                f"{pos}S / {neg}W",
                fontsize=7.5,
                fontname="hebo" if pos > 0 else "helv",
                color=ACCENT if pos >= 2 and neg == 0 else (RED_INK if neg > pos else MUTED),
                align=0,
            )
            y_cur += row_h

        self.y = y_cur + 8.0

    def draw_four_factors_bar_chart(self, olq_lookup: dict[str, dict[str, Any]]) -> None:
        """Draw a bar graph comparing the 4 official SSB Factor conglomerates."""
        row_h = 30.0
        chart_h = len(SSB_FOUR_FACTORS) * row_h + 44.0
        self.ensure_space(chart_h + 24.0)
        self.draw_text(
            "4 Official OLQ Factor Conglomerates (Group Comparison)",
            fontsize=10.5,
            color=ACCENT,
            fontname="hebo",
            gap_after=2.0,
        )
        self.draw_text(
            "Compares total Strong vs. Needs Work exhibitions across the 4 SSB Factor groups to pinpoint which group is most lacking.",
            fontsize=8.2,
            color=MUTED,
            gap_after=8.0,
        )

        factor_stats: list[tuple[str, int, int]] = []
        max_f = 4
        for f_name, f_olqs in SSB_FOUR_FACTORS:
            f_pos = sum(int(olq_lookup.get(q, {}).get("constructive_count", 0)) for q in f_olqs)
            f_neg = sum(int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) for q in f_olqs)
            max_f = max(max_f, f_pos, f_neg)
            factor_stats.append((f_name, f_pos, f_neg))

        label_x = MARGIN_X
        label_w = 155.0
        bar_x = MARGIN_X + label_w + 8.0
        bar_max_w = CONTENT_W - label_w - 75.0

        y_cur = self.y
        for f_name, f_pos, f_neg in factor_stats:
            lbl_rect = pymupdf.Rect(label_x, y_cur + 2.0, label_x + label_w, y_cur + row_h)
            self.page.insert_textbox(lbl_rect, f_name, fontsize=8.5, fontname="hebo", color=INK, align=0)

            track_rect = pymupdf.Rect(bar_x, y_cur + 5.0, bar_x + bar_max_w, y_cur + 21.0)
            self.page.draw_rect(track_rect, color=None, fill=(0.95, 0.96, 0.95))

            if f_pos > 0:
                w_pos = max(5.0, (f_pos / float(max_f)) * bar_max_w)
                self.page.draw_rect(
                    pymupdf.Rect(bar_x, y_cur + 5.0, bar_x + w_pos, y_cur + 12.5),
                    color=None,
                    fill=ACCENT,
                )
            if f_neg > 0:
                w_neg = max(5.0, (f_neg / float(max_f)) * bar_max_w)
                self.page.draw_rect(
                    pymupdf.Rect(bar_x, y_cur + 13.5, bar_x + w_neg, y_cur + 21.0),
                    color=None,
                    fill=RED_INK,
                )

            val_rect = pymupdf.Rect(bar_x + bar_max_w + 6.0, y_cur + 4.0, MARGIN_X + CONTENT_W, y_cur + row_h)
            self.page.insert_textbox(
                val_rect,
                f"{f_pos} Strong / {f_neg} Weak",
                fontsize=7.8,
                fontname="hebo",
                color=ACCENT if f_pos > f_neg else RED_INK,
                align=0,
            )
            y_cur += row_h

        self.y = y_cur + 8.0

    def finalize(self) -> bytes:
        total = len(self.doc)
        for i, pg in enumerate(self.doc, start=1):
            footer = pymupdf.Rect(MARGIN_X, PAGE_H - 26.0, PAGE_W - MARGIN_X, PAGE_H - 10.0)
            pg.insert_textbox(
                footer,
                f"Reflect - SSB Psychological Assessment Dossier  |  Page {i} of {total}",
                fontsize=8.0,
                fontname="helv",
                color=MUTED,
                align=1,
            )
        for page_no, rect, key in self.pending_links:
            dest = self.anchors.get(key)
            if dest is None:
                continue
            dest_page, dest_y = dest
            self.doc[page_no].insert_link(
                {
                    "kind": pymupdf.LINK_GOTO,
                    "from": rect,
                    "page": dest_page,
                    "to": pymupdf.Point(MARGIN_X, max(MARGIN_TOP, dest_y)),
                }
            )
        return self.doc.tobytes()


def build_report_pdf(
    candidate_name: str,
    candidate_email: str,
    created_at: datetime,
    summary: str,
    limitations: str,
    reflection_prompts: list[str],
    recurring_olqs: list[dict[str, Any]],
    contradictions: list[str],
    skipped_flags: list[dict[str, Any]],
    duplicate_word_checks: list[dict[str, Any]],
    booklet_highlights: list[dict[str, Any]],
    personality_narrative: str | None = None,
    piq_summary: dict[str, str] | None = None,
) -> bytes:
    """Generate a clean 4-part SSB Psychologist PDF report with content-only phrase highlights."""
    pdf = _PdfBuilder()

    # Header
    pdf.draw_text("SSB PSYCHOLOGICAL ASSESSMENT REPORT", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
    pdf.draw_text("Psychologist Evaluation & Personality Analysis", fontsize=17.0, color=INK, fontname="hebo", gap_after=4.0)
    pdf.draw_text(
        f"Candidate: {candidate_name or candidate_email} ({candidate_email})  |  Evaluated: {created_at.strftime('%d %b %Y, %H:%M UTC')}",
        fontsize=9.0,
        color=MUTED,
        gap_after=6.0,
    )
    pdf.draw_divider(gap_before=2.0, gap_after=10.0)

    constructive_items = [b for b in booklet_highlights if b.get("color") == "green"]
    flagged_items = [b for b in booklet_highlights if b.get("color") == "red"]
    neutral_items = [b for b in booklet_highlights if b.get("color") == "yellow"]

    # Pre-compute OLQ statuses so Section 1 paragraphs, Section 2 spider/table/contradictions, and Section 3 habits stay unified
    olq_lookup = {str(o.get("olq", "")): o for o in recurring_olqs}
    headers = ["Officer-Like Quality", "Status", "Count", "Tests", "Strong", "Needs Work"]
    col_widths = [148.0, 88.0, 38.0, 118.0, 48.0, 71.0]
    rows: list[list[str]] = []
    exhibited_list: list[str] = []
    less_exhibited_list: list[str] = []
    contradicted_list: list[str] = []
    shown_poorly_list: list[str] = []
    missed_list: list[str] = []
    olq_status_map: dict[str, str] = {}

    for olq_name in OFFICIAL_15_OLQS:
        entry = olq_lookup.get(olq_name)
        if not entry:
            missed_list.append(olq_name)
            olq_status_map[olq_name] = "Missed"
            rows.append([olq_name, "Missed", "0x", "-", "0", "0"])
            continue
        occ = int(entry.get("occurrence_count", 0))
        pos = int(entry.get("constructive_count", 0))
        neg = int(entry.get("needs_reflection_count", 0))
        tests = ", ".join(str(t) for t in (entry.get("test_types") or [])) or "-"
        if pos > 0 and neg > 0:
            status_lbl = "Contradicted"
            contradicted_list.append(olq_name)
        elif pos == 0 and neg > 0:
            status_lbl = "Shown Poorly"
            shown_poorly_list.append(olq_name)
        elif pos >= 2:
            status_lbl = "Exhibited"
            exhibited_list.append(olq_name)
        elif pos == 1:
            status_lbl = "Less Exhibited"
            less_exhibited_list.append(olq_name)
        else:
            status_lbl = "Neutral"
        olq_status_map[olq_name] = status_lbl
        rows.append([olq_name, status_lbl, f"{occ}x", tests, str(pos), str(neg)])

    # SECTION 1: Detailed Personality Review (Paragraphs for Review, Positives & Areas of Concern)
    pdf.draw_section_heading("Section 1", "Personality Review")
    personality_para = (personality_narrative or "").strip() or _build_personality_paragraph(
        recurring_olqs=recurring_olqs,
        constructive_count=len(constructive_items),
        neutral_count=len(neutral_items),
        flagged_count=len(flagged_items),
        skipped_count=len(skipped_flags),
        contradictions=contradictions,
        candidate_name=candidate_name,
    )
    pdf.draw_text(personality_para, fontsize=9.5, color=INK, gap_after=8.0)

    length_rows = length_summary(booklet_highlights)
    if length_rows:
        pdf.draw_text("Length", fontsize=10.5, color=ACCENT, fontname="hebo", gap_after=3.0)
        pdf.draw_table(["Type", "Okay", "Short"], length_rows, [90.0, 70.0, 70.0])

    pdf.draw_subheading_with_body(
        "Positives & Strengths Observed (Summary):",
        _build_positives_paragraph(
            candidate_name=candidate_name,
            constructive_items=constructive_items,
            exhibited_list=exhibited_list + less_exhibited_list,
        ),
        title_color=ACCENT,
        gap_after=7.0,
    )

    wat_all = [b for b in booklet_highlights if str(b.get("test_type") or "").upper() == "WAT"]
    srt_all = [b for b in booklet_highlights if str(b.get("test_type") or "").upper() == "SRT"]
    wat_att = sum(1 for b in wat_all if str(b.get("response_text") or "").strip())
    srt_att = sum(1 for b in srt_all if str(b.get("response_text") or "").strip())

    pdf.draw_subheading_with_body(
        "Areas of Concern / Negatives Observed (Summary):",
        _build_concerns_paragraph(
            candidate_name=candidate_name,
            contradictions=contradictions,
            skipped_flags=skipped_flags,
            duplicate_word_checks=duplicate_word_checks,
            flagged_items=flagged_items,
            wat_attempted=wat_att,
            wat_total=len(wat_all),
            srt_attempted=srt_att,
            srt_total=len(srt_all),
        ),
        title_color=RED_INK,
        gap_after=8.0,
    )

    # SECTION 2: What the PIQ says, set beside what the tests showed
    pdf.draw_section_heading("Section 2", "Your PIQ and your test answers", min_follow_space=160.0)

    total_flagged_responses = len(flagged_items)
    total_constructive_responses = len(constructive_items)
    contradicted_phrase = (
        f" These qualities appear in one answer and fail in another: {', '.join(contradicted_list)}."
        if contradicted_list
        else ""
    )
    pdf.draw_text(
        f"Of the answers in this set, {total_constructive_responses} show a clear action, "
        f"{len(neutral_items)} only set the scene or state a fact, and {total_flagged_responses} avoid the situation or were left blank."
        f"{contradicted_phrase}",
        fontsize=9.2,
        color=INK,
        gap_after=6.0,
    )

    if contradictions:
        pdf.ensure_space(60.0)
        pdf.draw_text("Where the PIQ and the answers do not match:", fontsize=9.8, color=RED_INK, fontname="hebo", gap_after=2.5)
        for c in contradictions:
            pdf.draw_text(f"- {c}", fontsize=9.0, color=INK, gap_after=2.5)
        pdf.y += 4.0

    # Test-Wise Psychological Snapshot (TAT, WAT, SRT, SDT)
    test_snapshot_rows: list[list[str]] = []
    for t_code in SECTION_ORDER:
        t_items = [b for b in booklet_highlights if str(b.get("test_type", "")).upper() == t_code]
        if not t_items:
            continue
        t_att = sum(1 for b in t_items if str(b.get("response_text") or "").strip())
        t_green = sum(1 for b in t_items if str(b.get("color", "")).lower() == "green")
        t_yellow = sum(1 for b in t_items if str(b.get("color", "")).lower() == "yellow")
        t_red = sum(1 for b in t_items if str(b.get("color", "")).lower() == "red")
        signal = (
            "Strong & Grounded"
            if t_green > 0 and t_red == 0
            else ("Mixed Consistency" if t_green >= t_red else "Needs Focus")
        )
        test_snapshot_rows.append([t_code, f"{t_att}/{len(t_items)}", str(t_green), str(t_yellow), str(t_red), signal])

    if test_snapshot_rows:
        pdf.ensure_space(130.0)
        pdf.draw_text("Test-Wise Psychological Snapshot:", fontsize=10.5, color=ACCENT, fontname="hebo", gap_after=4.0)
        pdf.draw_table(
            ["Test", "Attempted", "Strong", "Neutral", "Flagged", "Key Signal"],
            test_snapshot_rows,
            [56.0, 72.0, 56.0, 56.0, 56.0, 215.0],
        )

    # Plain comparison: what the form says, and whether the written answers agree.
    piq_fields = [
        ("Education", "education", ("Effective Intelligence", "Reasoning Ability", "Organizing Ability")),
        ("Sport and activity", "activities", ("Stamina", "Cooperation", "Social Adaptability", "Liveliness")),
        ("Responsibility", "responsibilities", ("Sense of Responsibility", "Initiative", "Ability to Influence the Group")),
        ("Achievement", "achievements", ("Determination", "Self-Confidence", "Courage")),
    ]
    piq_rows: list[list[str]] = []
    for lbl, key, mapped_olqs in piq_fields:
        val = (piq_summary or {}).get(key, "").strip()
        if not val:
            continue
        words = val.split()
        short_val = val if len(words) <= 22 else " ".join(words[:22]) + "..."
        strong_hits = [q for q in mapped_olqs if int(olq_lookup.get(q, {}).get("constructive_count", 0)) > 0]
        weak_hits = [q for q in mapped_olqs if int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) > 0]
        if strong_hits and not weak_hits:
            verdict = f"The answers support this, mainly {strong_hits[0]}."
        elif strong_hits and weak_hits:
            verdict = f"Partly. {strong_hits[0]} appears, and {weak_hits[0]} does not hold."
        elif weak_hits:
            verdict = f"The answers pull against this, mainly {weak_hits[0]}."
        else:
            verdict = "The answers do not show this yet."
        piq_rows.append([lbl, short_val, verdict])

    if piq_rows:
        pdf.ensure_space(150.0)
        pdf.draw_text("Does the writing agree with the PIQ?", fontsize=10.5, color=ACCENT, fontname="hebo", gap_after=2.0)
        pdf.draw_text(
            "Each row is one part of the form. The last column says whether the test answers agreed with it.",
            fontsize=8.6,
            color=MUTED,
            gap_after=4.0,
        )
        pdf.draw_table(
            ["On the form", "What you reported", "What the answers show"],
            piq_rows,
            [88.0, 230.0, 193.0],
        )
    else:
        pdf.draw_subheading_with_body(
            "Does the writing agree with the PIQ?",
            "No PIQ details were available for this report, so the form and the answers could not be set side by side.",
            title_color=ACCENT,
            title_size=10.0,
            body_size=8.8,
            gap_after=10.0,
        )

    # SECTION 3: OLQs Detailed Spider Graph & Table
    pdf.draw_section_heading("Section 3", "OLQs Detailed Spider Graph & Table", min_follow_space=385.0)
    pdf.draw_olq_spider_chart(recurring_olqs)
    pdf.draw_table(headers, rows, col_widths)

    pdf.ensure_space(100.0)
    pdf.draw_text("How to Read Your OLQ Scorecard:", fontsize=9.5, color=ACCENT, fontname="hebo", gap_after=2.0)
    pdf.draw_text(
        "- Strong: Responses where you actively demonstrated this quality (plotted on the Spider Graph).\n"
        "- Needs Work: Responses where this quality was weak, mismatched the prompt, or contradicted other answers.\n"
        "- Exhibited (2+ Strong, 0 Needs Work)  |  Less Exhibited (1 Strong, 0 Needs Work)  |  Contradicted (Mixed)  |  Shown Poorly  |  Missed",
        fontsize=8.3,
        color=MUTED,
        gap_after=8.0,
    )

    # SECTION 4: OLQ Expression & 4-Factor Conglomerate Bar Graphs
    pdf.draw_section_heading("Section 4", "OLQ Expression & 4-Factor Conglomerate Bar Graphs", min_follow_space=295.0)
    pdf.draw_olq_expression_bar_chart(recurring_olqs)

    sorted_by_strong = sorted(
        OFFICIAL_15_OLQS,
        key=lambda q: int(olq_lookup.get(q, {}).get("constructive_count", 0)),
        reverse=True,
    )
    overly_expressed = [q for q in sorted_by_strong if int(olq_lookup.get(q, {}).get("constructive_count", 0)) >= 3][:4]
    under_expressed = [
        q for q in OFFICIAL_15_OLQS
        if int(olq_lookup.get(q, {}).get("constructive_count", 0)) <= 1
    ]
    pdf.draw_subheading_with_body(
        "Overly Expressed vs. Under-Expressed Qualities:",
        f"Strongly / Overly Expressed: {', '.join(overly_expressed) if overly_expressed else 'None dominant yet'}.\n"
        f"Under-Expressed / Lacking: {', '.join(under_expressed) if under_expressed else 'None — balanced coverage across all 15 OLQs'}.",
        title_color=INK,
        title_size=9.3,
        body_size=8.8,
        gap_after=8.0,
    )

    pdf.draw_four_factors_bar_chart(olq_lookup)
    factor_ranked = sorted(
        [
            (
                f_name,
                sum(int(olq_lookup.get(q, {}).get("constructive_count", 0)) for q in f_olqs)
                - sum(int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) for q in f_olqs),
                sum(int(olq_lookup.get(q, {}).get("constructive_count", 0)) for q in f_olqs),
                sum(int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) for q in f_olqs),
            )
            for f_name, f_olqs in SSB_FOUR_FACTORS
        ],
        key=lambda x: x[1],
    )
    weakest_factor = factor_ranked[0]
    strongest_factor = factor_ranked[-1]
    pdf.draw_subheading_with_body(
        "4-Factor Group Takeaway:",
        f"Strongest Group: {strongest_factor[0]} ({strongest_factor[2]} Strong, {strongest_factor[3]} Needs Work).  "
        f"Weakest group in this set: {weakest_factor[0]} ({weakest_factor[2]} strong, {weakest_factor[3]} needing work).",
        title_color=ACCENT,
        title_size=9.3,
        body_size=8.8,
        gap_after=8.0,
    )

    per_test_counts: dict[str, int] = {}
    item_num_label: dict[int, str] = {}
    item_anchor: dict[int, str] = {}
    for bh in booklet_highlights:
        tt_key = str(bh.get("test_type") or "").upper()
        per_test_counts[tt_key] = per_test_counts.get(tt_key, 0) + 1
        n_idx = per_test_counts[tt_key]
        item_num_label[id(bh)] = f"{tt_key} {n_idx:02d}"
        item_anchor[id(bh)] = f"{tt_key}-{n_idx:02d}"

    # SECTION 5: Flags only. The habit and the neutral notes come after this.
    pdf.draw_section_heading("Section 5", "Flags", min_follow_space=70.0)
    if flagged_items:
        pdf.draw_text(
            "These answers avoid the situation, turn negative, or were left blank.",
            fontsize=9.0,
            color=INK,
            gap_after=4.0,
        )
        for b in flagged_items:
            item_tag = item_num_label.get(id(b), str(b.get("test_type") or ""))
            why = str(b.get("observation") or b.get("interpretation") or "").strip()
            if len(why.split()) > 28:
                why = " ".join(why.split()[:28]) + "..."
            pdf.ensure_space(36.0)
            pdf.draw_text(
                item_tag,
                fontsize=9.2,
                color=ACCENT,
                fontname="hebo",
                gap_after=1.0,
                link=item_anchor.get(id(b)),
            )
            if why:
                pdf.draw_text(why, fontsize=8.8, color=INK, gap_after=3.0)
    else:
        pdf.draw_text("No answer in this set was flagged.", fontsize=9.0, color=MUTED)

    habit_targets = contradicted_list + shown_poorly_list + less_exhibited_list
    if len(habit_targets) < 4:
        habit_targets = habit_targets + [name for name in missed_list if name not in habit_targets]
    pdf.draw_section_heading("Section 6", "Habits for the qualities to build", min_follow_space=80.0)
    pdf.draw_text(
        "These are the qualities this set did not show clearly, and one habit for each.",
        fontsize=9.0,
        color=INK,
        gap_after=4.0,
    )
    seen_habits: set[str] = set()
    habit_shown = 0
    for olq_name in habit_targets:
        if olq_name in seen_habits or habit_shown >= 6:
            continue
        routine = OLQ_HABITS.get(olq_name)
        if not routine:
            continue
        seen_habits.add(olq_name)
        habit_shown += 1
        status_tag = olq_status_map.get(olq_name, "Focus")
        pdf.draw_text(
            f"{olq_name} ({status_tag}): {routine}",
            fontsize=9.0,
            color=INK,
            gap_after=3.0,
        )
    if habit_shown == 0:
        pdf.draw_text("The qualities that appeared in this set do not need a separate habit.", fontsize=9.0, color=MUTED)

    pdf.draw_section_heading("Section 7", "Improvements from neutral answers", min_follow_space=70.0)
    if neutral_items:
        pdf.draw_text(
            "These answers are acceptable, and they do not yet show a quality. Each note stays with that answer.",
            fontsize=9.0,
            color=INK,
            gap_after=4.0,
        )
        for b in neutral_items:
            item_tag = item_num_label.get(id(b), str(b.get("test_type") or ""))
            advice = advice_for_response(
                str(b.get("test_type") or ""),
                str(b.get("response_text") or ""),
                str(b.get("recommendation") or ""),
                "yellow",
            )
            if not advice:
                advice = str(b.get("observation") or "").strip()
            if len(advice.split()) > 36:
                advice = " ".join(advice.split()[:36]) + "..."
            pdf.ensure_space(40.0)
            pdf.draw_text(
                item_tag,
                fontsize=9.2,
                color=ACCENT,
                fontname="hebo",
                gap_after=1.0,
                link=item_anchor.get(id(b)),
            )
            if advice:
                pdf.draw_text(advice, fontsize=8.8, color=INK, gap_after=3.0)
    else:
        pdf.draw_text("No answer in this set was only neutral.", fontsize=9.0, color=MUTED)

    # SECTION 8: Full answers, coloured sentence by sentence
    if booklet_highlights:
        pdf.new_page()
        pdf.draw_section_heading(
            "Section 8",
            "Detailed analysis",
        )
        pdf.draw_text(
            "Green: a practical action, or a WAT thought that shows what you would do. "
            "Yellow: a scene, a fact, or a dictionary meaning. "
            "Red: the line avoids the situation, turns negative, or was left blank.",
            fontsize=9.0,
            color=INK,
            gap_after=8.0,
        )

        grouped: dict[str, list[dict[str, Any]]] = {k: [] for k in SECTION_ORDER}
        for bh in booklet_highlights:
            tt = str(bh.get("test_type", "")).upper()
            grouped.setdefault(tt, []).append(bh)

        for tt in SECTION_ORDER:
            items = grouped.get(tt) or []
            if not items:
                continue
            pdf.draw_text(SECTION_TITLES.get(tt, tt), fontsize=12.0, color=ACCENT, fontname="hebo", gap_after=6.0)
            for idx, bh in enumerate(items, start=1):
                color_key = str(bh.get("color", "yellow")).lower()
                raw_stim = str(bh.get("stimulus_text") or "").replace("PICTURE CONTEXT:", "").strip()
                if tt == "TAT":
                    stim = f"Picture {idx:02d}"
                elif tt == "WAT":
                    stim = raw_stim.split("[")[0].strip()[:48] or f"Word {idx:02d}"
                else:
                    stim = raw_stim.split("[")[0].strip()
                    if len(stim) > 140:
                        stim = stim[:137].rstrip() + "..."
                    stim = stim or f"{tt} {idx:02d}"
                resp_txt = str(bh.get("response_text") or bh.get("full_response") or "[Skipped]")
                quoted_txt = str(bh.get("quoted_text") or "")
                obs = str(bh.get("observation") or "").strip()
                interp = str(bh.get("interpretation") or "").strip()
                rec = str(bh.get("recommendation") or "").strip()
                olqs = ", ".join(str(o) for o in (bh.get("potential_olqs") or []))

                img_path: Path | None = None
                media_url = bh.get("media_url")
                if isinstance(media_url, str) and media_url.strip():
                    candidate_path = TAT_MEDIA_DIR / media_url.rsplit("/", 1)[-1]
                    if candidate_path.is_file():
                        img_path = candidate_path

                pdf.ensure_space(210.0 if img_path else 80.0)
                pdf.mark_anchor(f"{tt}-{idx:02d}")
                pdf.draw_text(
                    f"{idx:02d}   {stim}",
                    fontsize=11.0,
                    color=INK,
                    fontname="hebo",
                    gap_after=1.0,
                )
                if img_path and img_path.is_file():
                    img_w = 250.0
                    img_h = 168.0
                    pdf.ensure_space(img_h + 12.0)
                    frame = pymupdf.Rect(MARGIN_X, pdf.y, MARGIN_X + img_w, pdf.y + img_h)
                    pdf.page.draw_rect(frame, color=LINE, fill=(0.97, 0.97, 0.96), width=0.6)
                    try:
                        pdf.page.insert_image(frame, filename=str(img_path), keep_proportion=True)
                    except Exception:
                        pdf.draw_text("Picture could not be placed.", fontsize=8.5, color=MUTED, gap_after=4.0)
                    pdf.y += img_h + 8.0

                words = word_count(resp_txt if resp_txt != "[Skipped]" else "")
                sentences = paint_sentences(resp_txt, color_key, quoted_txt, tt)
                pdf.draw_marked_sentences(sentences)

                if tt == "TAT":
                    if words < 100:
                        length_line = f"Length: {words} words. A story should be 100 to 150 words."
                    elif words <= 150:
                        length_line = f"Length: {words} words. This sits inside the 100 to 150 word range."
                    else:
                        length_line = f"Length: {words} words. This is past 150 words. Keep the story inside that range."
                    colors = [mark for _sentence, mark in sentences]
                    if words == 0:
                        theme = "Not written"
                    elif "red" in colors and "green" in colors:
                        theme = "Mixed"
                    else:
                        theme = theme_rating(colors[0] if colors else "yellow", words)
                    pdf.draw_text(f"Theme: {theme}", fontsize=9.0, color=INK, fontname="hebo", gap_after=2.0)
                    if obs:
                        pdf.draw_text(f"Action: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    shortcoming = interp if color_key != "green" or words < 100 or words > 150 else ""
                    if shortcoming:
                        pdf.draw_text(f"Shortcoming: {shortcoming.strip()}", fontsize=9.0, color=INK, gap_after=2.0)
                    advice = advice_for_response("TAT", resp_txt if resp_txt != "[Skipped]" else "", rec, color_key)
                    if advice:
                        pdf.draw_text(f"Suggestion: {advice}", fontsize=9.0, color=INK, gap_after=2.0)
                    pdf.draw_text(length_line, fontsize=8.5, color=MUTED, gap_after=2.0)
                    if olqs:
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                elif tt == "SDT":
                    if olqs and color_key == "green":
                        pdf.draw_text(f"Qualities: {olqs}", fontsize=9.0, color=ACCENT, fontname="hebo", gap_after=2.0)
                    if obs:
                        pdf.draw_text(f"Reading: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    advice = advice_for_response("SDT", resp_txt if resp_txt != "[Skipped]" else "", rec, color_key)
                    if advice:
                        pdf.draw_text(f"Improvement: {advice}", fontsize=9.0, color=INK, gap_after=2.0)
                elif tt == "WAT":
                    mark = thought_mark(resp_txt if resp_txt != "[Skipped]" else "")
                    if obs:
                        pdf.draw_text(f"Thought: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if olqs and mark == "green":
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    fix = advice_for_response("WAT", resp_txt if resp_txt != "[Skipped]" else "", rec, color_key)
                    if fix:
                        pdf.draw_text(f"Improvement: {fix}", fontsize=9.0, color=INK, gap_after=2.0)
                else:
                    if obs:
                        pdf.draw_text(f"Reading: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if olqs and color_key == "green":
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    fix = advice_for_response(tt, resp_txt if resp_txt != "[Skipped]" else "", rec, color_key)
                    if fix:
                        pdf.draw_text(f"Improvement: {fix}", fontsize=9.0, color=INK, gap_after=2.0)

                pdf.draw_divider(gap_before=3.0, gap_after=7.0)

    # SECTION 9: Overview and way forward. Individual answers stay in the sections above.
    pdf.draw_section_heading("Section 9", "Conclusion and way forward", min_follow_space=110.0)
    focus_names = ", ".join(seen_habits) if seen_habits else "the qualities already visible in the writing"
    shown_names = ", ".join((exhibited_list + less_exhibited_list)[:4]) or "no single quality often enough to name"
    pdf.draw_text(
        f"This set reads as {len(constructive_items)} practical answers, {len(neutral_items)} neutral answers, "
        f"and {len(flagged_items)} flagged answers. The clearest qualities were {shown_names}. "
        f"The stronger factor group was {strongest_factor[0]}. The thinner factor group was {weakest_factor[0]}.",
        fontsize=9.4,
        color=INK,
        gap_after=5.0,
    )
    piq_agree = sum(1 for row in piq_rows if str(row[2]).startswith("The answers support"))
    piq_line = (
        f"On the PIQ, {piq_agree} of {len(piq_rows)} areas are supported by the writing."
        if piq_rows
        else "The PIQ could not be set beside the writing in this report."
    )
    pdf.draw_text(piq_line, fontsize=9.4, color=INK, gap_after=5.0)
    pdf.draw_text(
        f"The way forward is to keep the practical standard already in this set, and to practise {focus_names} "
        "so those qualities appear in the writing itself. Use the flags, the habits, and the neutral notes above as the working list.",
        fontsize=9.4,
        color=INK,
        gap_after=8.0,
    )
    pdf.draw_highlighted_content(
        '"We are what we repeatedly do. Excellence, then, is not an act, but a habit." - Will Durant (on Aristotle)',
        ink_bg=(0.92, 0.96, 0.94),
        fontsize=9.5,
    )

    return pdf.finalize()
