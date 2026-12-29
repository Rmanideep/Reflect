from __future__ import annotations

from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import math
import os
from pathlib import Path
import re
import threading
from typing import Any
from urllib.request import Request, urlopen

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
DEFAULT_MEDIA_PUBLIC_URL = "https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev"
_SAFE_TAT_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp)$", re.IGNORECASE)
_TAT_STIM_FILENAME_RE = re.compile(r"\b(tat_[A-Za-z0-9._-]+\.(?:jpe?g|png|webp))\b", re.IGNORECASE)
_TAT_IMAGE_CACHE: OrderedDict[str, bytes] = OrderedDict()
_TAT_IMAGE_CACHE_LOCK = threading.Lock()
_TAT_IMAGE_CACHE_MAX = 80
_TAT_PDF_MAX_PX = 750


def _resolve_tat_filename(media_url: Any, stimulus_text: Any = None) -> str | None:
    if isinstance(media_url, str) and media_url.strip():
        candidate = media_url.split("?", 1)[0].rsplit("/", 1)[-1].strip()
        if _SAFE_TAT_FILENAME_RE.match(candidate):
            return candidate
    if isinstance(stimulus_text, str) and stimulus_text.strip():
        match = _TAT_STIM_FILENAME_RE.search(stimulus_text)
        if match:
            candidate = match.group(1)
            if _SAFE_TAT_FILENAME_RE.match(candidate):
                return candidate
    return None


def _compress_tat_image(raw_bytes: bytes, ext: str) -> bytes:
    filetype = "jpeg" if ext.lower() in ("jpg", "jpeg") else ext.lower()
    src_doc = pymupdf.open(stream=raw_bytes, filetype=filetype)
    try:
        page = src_doc[0]
        rect = page.rect
        scale = min(1.0, _TAT_PDF_MAX_PX / max(rect.width, 1.0))
        pix = page.get_pixmap(
            matrix=pymupdf.Matrix(scale, scale),
            colorspace=pymupdf.csRGB,
            alpha=False,
        )
        return pix.tobytes("jpeg", jpg_quality=78)
    finally:
        src_doc.close()


def _fetch_tat_image_bytes(filename: str) -> bytes | None:
    with _TAT_IMAGE_CACHE_LOCK:
        cached = _TAT_IMAGE_CACHE.get(filename)
        if cached is not None:
            _TAT_IMAGE_CACHE.move_to_end(filename)
            return cached

    raw: bytes | None = None
    local_path = TAT_MEDIA_DIR / filename
    if local_path.is_file():
        try:
            raw = local_path.read_bytes()
        except OSError:
            raw = None

    if raw is None:
        base_url = (os.getenv("MEDIA_PUBLIC_URL") or DEFAULT_MEDIA_PUBLIC_URL).strip().rstrip("/")
        url = f"{base_url}/media/tat/{filename}"
        try:
            req = Request(url, headers={"User-Agent": "Reflect-PDF/1.0"})
            with urlopen(req, timeout=6.0) as resp:
                raw = resp.read()
        except Exception:
            return None

    if not raw:
        return None
    ext = filename.rsplit(".", 1)[-1]
    try:
        optimized = _compress_tat_image(raw, ext)
    except Exception:
        optimized = raw

    with _TAT_IMAGE_CACHE_LOCK:
        _TAT_IMAGE_CACHE[filename] = optimized
        _TAT_IMAGE_CACHE.move_to_end(filename)
        while len(_TAT_IMAGE_CACHE) > _TAT_IMAGE_CACHE_MAX:
            _TAT_IMAGE_CACHE.popitem(last=False)
    return optimized


def _prefetch_tat_images(items: list[dict[str, Any]]) -> dict[str, bytes]:
    filenames = list(
        dict.fromkeys(
            fname
            for item in items
            if (fname := _resolve_tat_filename(item.get("media_url"), item.get("stimulus_text")))
        )
    )
    if not filenames:
        return {}
    results: dict[str, bytes] = {}
    with ThreadPoolExecutor(max_workers=min(6, len(filenames))) as pool:
        future_map = {fname: pool.submit(_fetch_tat_image_bytes, fname) for fname in filenames}
        for fname, future in future_map.items():
            try:
                data = future.result()
            except Exception:
                data = None
            if data:
                results[fname] = data
    return results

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


class _PdfBuilder:
    def __init__(self, footer_label: str = "SSB Psych Evaluation Report") -> None:
        self.footer_label = footer_label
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
        align: int = 0,
    ) -> None:
        safe = _ascii_safe(text)
        h = self.measure_height(safe, width, fontsize)
        self.ensure_space(h)
        rect = pymupdf.Rect(x, self.y, x + width, self.y + h + 8.0)
        draw_color = ACCENT if link else color
        self.page.insert_textbox(rect, safe, fontsize=fontsize, fontname=fontname, color=draw_color, align=align)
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

    def draw_divider(
        self,
        gap_before: float = 4.0,
        gap_after: float = 8.0,
        color: tuple[float, float, float] = LINE,
        width: float = 0.6,
    ) -> None:
        self.y += gap_before
        self.ensure_space(gap_after + 2.0)
        self.page.draw_line(
            pymupdf.Point(MARGIN_X, self.y),
            pymupdf.Point(PAGE_W - MARGIN_X, self.y),
            color=color,
            width=width,
        )
        self.y += gap_after

    def draw_section_heading(
        self,
        eyebrow: str,
        heading: str,
        min_follow_space: float = 90.0,
        *,
        new_page: bool = True,
    ) -> None:
        if new_page and self.y > MARGIN_TOP + 1.0:
            self.new_page()
        else:
            self.ensure_space(48.0 + min_follow_space)
        self.draw_text(eyebrow.upper(), fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=1.0)
        self.draw_text(heading, fontsize=17.0, color=INK, fontname="hebo", gap_after=2.0)
        self.draw_divider(gap_before=1.0, gap_after=14.0, color=ACCENT, width=1.4)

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
        row_h: float = 21.0,
    ) -> None:
        def _row_height(cells: list[str]) -> float:
            needed = max(
                (self.measure_height(c, cw - 10.0, 8.3, line_height=1.36) for c, cw in zip(cells, col_widths)),
                default=row_h,
            )
            return max(row_h, needed + 6.0)

        all_rows = [headers] + rows
        total_table_h = sum(_row_height(r) for r in all_rows) + 8.0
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
                crect = pymupdf.Rect(x + 5.0, self.y + 4.0, x + cw - 4.0, self.y + rh - 1.0)
                rc = self.page.insert_textbox(
                    crect,
                    _ascii_safe(cell),
                    fontsize=8.3,
                    fontname="hebo" if bold else "helv",
                    color=INK,
                    align=0,
                )
                if rc < 0:
                    # Fallback if PyMuPDF metrics wrapped slightly tighter than estimate
                    self.page.insert_textbox(
                        pymupdf.Rect(x + 5.0, self.y + 2.0, x + cw - 4.0, self.y + rh + 2.0),
                        _ascii_safe(cell),
                        fontsize=7.6,
                        fontname="hebo" if bold else "helv",
                        color=INK,
                        align=0,
                    )
                x += cw
            self.y += rh

        _draw_row(headers, TABLE_HEADER_BG, bold=True)
        for idx, r in enumerate(rows):
            _draw_row(r, ROW_ALT_BG if idx % 2 == 1 else None, bold=False)
        self.y += 6.0

    def draw_highlighted_content(
        self,
        text: str,
        ink_bg: tuple[float, float, float],
        x: float = MARGIN_X,
        width: float = CONTENT_W,
        fontsize: float = 9.5,
    ) -> None:
        safe = _ascii_safe(text)
        h = self.measure_height(safe, width - 16.0, fontsize, line_height=1.28)
        box_h = h + 10.0
        self.ensure_space(box_h + 4.0)
        rect = pymupdf.Rect(x, self.y, x + width, self.y + box_h)
        self.page.draw_rect(rect, color=ink_bg, fill=ink_bg, width=0)
        trect = pymupdf.Rect(x + 8.0, self.y + 7.0, x + width - 8.0, self.y + box_h - 3.0)
        self.page.insert_textbox(trect, safe, fontsize=fontsize, fontname="helv", color=INK, align=0)
        self.y += box_h + 6.0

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

    def draw_olq_spider_chart(self, recurring_olqs: list[dict[str, Any]]) -> None:
        """Draw a large, cleanly aligned 15-axis Spider/Radar chart of Strong OLQ exhibitions."""
        chart_h = 282.0
        self.ensure_space(chart_h + 26.0)
        self.draw_text(
            "Qualities that appeared",
            fontsize=11.5,
            color=ACCENT,
            fontname="hebo",
            gap_after=4.0,
        )
        cx = PAGE_W / 2.0
        cy = self.y + 132.0
        radius = 102.0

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
            "Practical answers and flagged answers, by quality",
            fontsize=11.5,
            color=ACCENT,
            fontname="hebo",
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
            "The four factor groups",
            fontsize=11.5,
            color=ACCENT,
            fontname="hebo",
            gap_after=6.0,
        )

        factor_stats: list[tuple[str, int, int]] = []
        max_f = 4
        for f_name, f_olqs in SSB_FOUR_FACTORS:
            f_pos = sum(int(olq_lookup.get(q, {}).get("constructive_count", 0)) for q in f_olqs)
            f_neg = sum(int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) for q in f_olqs)
            max_f = max(max_f, f_pos, f_neg)
            factor_stats.append((f_name, f_pos, f_neg))

        label_x = MARGIN_X
        label_w = 150.0
        bar_x = MARGIN_X + label_w + 8.0
        bar_max_w = CONTENT_W - label_w - 96.0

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
                f"{self.footer_label}  |  Page {i} of {total}",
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
        try:
            return self.doc.tobytes()
        finally:
            self.doc.close()


def _short_line(text: str, limit: int = 18) -> str:
    words = [part for part in (text or "").split() if part.strip()]
    if not words:
        return ""
    if len(words) <= limit:
        return " ".join(words)
    return " ".join(words[:limit]).rstrip(".,;:") + "..."


_PULLBACK = (
    "felt unsure",
    "said nothing",
    "walked away",
    "walked back",
    "left blank",
    "nothing was written",
)


def _how_quality(name: str, items: list[dict[str, Any]], fallback: str, *, practical: bool = False) -> str:
    """How this quality showed up, from the answer that carried it."""
    for item in items:
        tagged = [str(olq) for olq in (item.get("potential_olqs") or [])]
        if name not in tagged:
            continue
        quote = _short_line(str(item.get("quoted_text") or ""))
        observation = _short_line(str(item.get("observation") or ""))
        if practical and quote and any(phrase in quote.lower() for phrase in _PULLBACK):
            quote = ""
        line = quote or observation
        if line and not (practical and any(phrase in line.lower() for phrase in _PULLBACK)):
            return line
    return fallback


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

    title_text = "SSB Psych Evaluation Report"
    date_text = created_at.strftime("%d %B %Y, %H:%M UTC")
    title_h = pdf.measure_height(title_text, 345.0, 21.0)
    pdf.page.insert_textbox(
        pymupdf.Rect(MARGIN_X, pdf.y, MARGIN_X + 345.0, pdf.y + title_h + 6.0),
        title_text,
        fontsize=21.0,
        fontname="hebo",
        color=INK,
        align=0,
    )
    pdf.page.insert_textbox(
        pymupdf.Rect(MARGIN_X + 345.0, pdf.y + 9.0, PAGE_W - MARGIN_X, pdf.y + title_h + 6.0),
        date_text,
        fontsize=9.0,
        fontname="helv",
        color=MUTED,
        align=2,
    )
    pdf.y += title_h + 2.0
    pdf.draw_divider(gap_before=2.0, gap_after=16.0, color=ACCENT, width=1.8)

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
    pdf.draw_section_heading("Section 1", "Personality Review", new_page=False)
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

    quality_cols = ["Quality", "How it showed"]
    quality_widths = [160.0, 351.0]
    strong_names = exhibited_list or less_exhibited_list

    def _format_tests(test_list: list[str]) -> str:
        unique = list(dict.fromkeys(str(t).upper() for t in test_list if str(t).strip()))
        if not unique:
            return "the battery"
        if len(unique) == 1:
            return unique[0]
        if len(unique) == 2:
            return f"{unique[0]} and {unique[1]}"
        return f"{', '.join(unique[:-1])}, and {unique[-1]}"

    def _strength_brief(name: str) -> str:
        entry = olq_lookup.get(name) or {}
        pos = int(entry.get("constructive_count") or entry.get("occurrences") or 0)
        test_list = [str(t).upper() for t in (entry.get("test_types") or []) if str(t).strip()]
        tests_str = _format_tests(test_list)
        num_tests = len(set(test_list))
        if num_tests >= 3 and pos >= 4:
            return f"Strongly shown across {tests_str}."
        if num_tests >= 2 and pos >= 3:
            return f"Consistently shown across {tests_str}."
        if num_tests >= 2:
            return f"Shown across {tests_str}."
        if pos >= 2:
            return f"Moderately shown in {tests_str}."
        return f"Briefly shown in {tests_str}."

    def _weakness_brief(name: str) -> str:
        if name in shown_poorly_list:
            return "Poorly shown. Responses leaned toward hesitation or avoidance rather than clear action."
        if name in contradicted_list:
            return "Inconsistent. Present in some responses, but contradicted or hesitant in others."
        return "Not seen at all in the written responses."

    strength_cols = ["Quality", "How well it showed"]
    pdf.ensure_space(115.0)
    pdf.draw_text("Strengths", fontsize=12.5, color=ACCENT, fontname="hebo", gap_after=3.5)
    if strong_names:
        named = ", ".join(strong_names[:3])
        pdf.draw_text(
            f"Clearest strengths across the battery: {named}.",
            fontsize=9.2,
            color=INK,
            gap_after=4.0,
        )
        strength_rows = [[name, _strength_brief(name)] for name in strong_names[:6]]
        pdf.draw_table(strength_cols, strength_rows, quality_widths)
    else:
        pdf.draw_text("No quality came through as a practical action.", fontsize=9.2, color=INK, gap_after=8.0)

    pdf.y += 6.0
    pdf.ensure_space(115.0)
    pdf.draw_text("Weaknesses", fontsize=12.5, color=RED_INK, fontname="hebo", gap_after=3.5)
    weak_names = shown_poorly_list + contradicted_list + missed_list
    if weak_names:
        overview_parts: list[str] = []
        if shown_poorly_list:
            overview_parts.append("poorly shown")
        if contradicted_list:
            overview_parts.append("inconsistent")
        if missed_list:
            overview_parts.append("not seen at all")
        pdf.draw_text(
            f"Qualities that were {', '.join(overview_parts)} in this battery.",
            fontsize=9.2,
            color=INK,
            gap_after=4.0,
        )
        weak_rows = [[name, _weakness_brief(name)] for name in weak_names[:8]]
        pdf.draw_table(strength_cols, weak_rows, quality_widths)
    else:
        pdf.draw_text("Every quality showed clearly with no weak or missing areas.", fontsize=9.2, color=INK, gap_after=6.0)
    pdf.y += 4.0

    length_rows = length_summary(booklet_highlights)
    if length_rows:
        pdf.ensure_space(150.0)
        pdf.draw_text("Length", fontsize=12.0, color=ACCENT, fontname="hebo", gap_after=4.0)
        note_x = MARGIN_X + 250.0
        start_y = pdf.y
        pdf.draw_table(["Type", "Accepted", "Short"], length_rows, [78.0, 80.0, 70.0])
        table_bottom = pdf.y
        pdf.page.insert_textbox(
            pymupdf.Rect(note_x, start_y, PAGE_W - MARGIN_X, start_y + 120.0),
            "Accepted\n"
            "TAT: 100 to 150 words\n"
            "WAT: more than 4 words\n"
            "SRT: more than 9 words\n"
            "SDT: 20 words or more\n\n"
            "Short\n"
            "Under that length, or blank.",
            fontsize=8.4,
            fontname="helv",
            color=MUTED,
            align=0,
        )
        pdf.y = max(table_bottom, start_y + 108.0)

    # SECTION 2: What the PIQ says, set beside what the tests showed
    pdf.draw_section_heading("Section 2", "Your PIQ and your test answers", min_follow_space=160.0)

    piq_mismatches = [
        c for c in contradictions if not str(c).strip().lower().startswith("timed completion in ")
    ]
    if piq_mismatches:
        pdf.ensure_space(90.0)
        pdf.draw_text("Where the PIQ and the answers do not match:", fontsize=11.0, color=RED_INK, fontname="hebo", gap_after=3.5)
        for c in piq_mismatches:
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
        test_snapshot_rows.append([t_code, f"{t_att}/{len(t_items)}", str(t_green), str(t_yellow), str(t_red)])

    if test_snapshot_rows:
        pdf.ensure_space(110.0)
        pdf.draw_table(
            ["Test", "Written", "Practical", "Neutral", "Flagged"],
            test_snapshot_rows,
            [80.0, 90.0, 100.0, 100.0, 100.0],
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
        primary_olq = mapped_olqs[0]
        primary_entry = olq_lookup.get(primary_olq) or {}
        primary_pos = int(primary_entry.get("constructive_count", 0))
        primary_neg = int(primary_entry.get("needs_reflection_count", 0))
        primary_tests = len(set(str(t) for t in (primary_entry.get("test_types") or []) if str(t).strip()))

        strong_hits = [q for q in mapped_olqs if int(olq_lookup.get(q, {}).get("constructive_count", 0)) >= 2]
        thin_hits = [q for q in mapped_olqs if int(olq_lookup.get(q, {}).get("constructive_count", 0)) == 1]
        weak_hits = [q for q in mapped_olqs if int(olq_lookup.get(q, {}).get("needs_reflection_count", 0)) > 0]

        if primary_pos == 0 and primary_neg > 0:
            verdict = (
                f"Poorly reflected. {primary_olq} shows hesitation against what your PIQ states. "
                f"Write steady, practical responses reflecting {primary_olq.lower()}."
            )
        elif primary_pos == 0 and not strong_hits:
            verdict = (
                f"Not seen yet despite being highlighted on your PIQ. "
                f"Bring real situations showing {primary_olq.lower()} naturally into your answers."
            )
        elif primary_pos == 1 and not weak_hits:
            other_note = f" ({strong_hits[0]} shows more clearly.)" if strong_hits else ""
            verdict = (
                f"Weakly supported. {primary_olq} is shown only lightly in the tests, though your PIQ claims it strongly.{other_note} "
                f"Include more genuine responses reflecting {primary_olq.lower()}."
            )
        elif strong_hits and weak_hits:
            verdict = (
                f"Moderately supported, though mixed. {strong_hits[0]} appears, while {weak_hits[0]} pulls back. "
                f"Keep your response tone steady and practical across every test."
            )
        elif primary_tests >= 3 and primary_pos >= 4 and not weak_hits:
            verdict = f"Strongly supported. {primary_olq} comes through clearly across the battery."
        elif strong_hits and not weak_hits:
            top = strong_hits[0]
            top_entry = olq_lookup.get(top) or {}
            top_tests = len(set(str(t) for t in (top_entry.get("test_types") or []) if str(t).strip()))
            if top_tests >= 3 and int(top_entry.get("constructive_count", 0)) >= 4:
                verdict = f"Strongly supported, led by {top} across the battery."
            else:
                verdict = (
                    f"Moderately supported, led by {top}. "
                    f"Add a few more concrete actions to reinforce {top.lower()}."
                )
        elif thin_hits:
            verdict = (
                f"Weakly supported. {thin_hits[0]} appears only briefly compared with your PIQ. "
                f"Bring more grounded examples showing {thin_hits[0].lower()} into your writing."
            )
        else:
            verdict = (
                f"Not seen yet in your written answers. "
                f"Reflect this area naturally where relevant to your own experience."
            )
        piq_rows.append([lbl, short_val, verdict])

    if piq_rows:
        pdf.ensure_space(155.0)
        pdf.draw_text("Does the writing agree with the PIQ?", fontsize=11.5, color=ACCENT, fontname="hebo", gap_after=4.5)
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
            title_size=11.5,
            body_size=9.2,
            gap_after=10.0,
        )

    # SECTION 3: OLQs Detailed Spider Graph & Table
    pdf.draw_section_heading("Section 3", "Qualities", min_follow_space=385.0)
    pdf.draw_olq_spider_chart(recurring_olqs)
    pdf.draw_table(headers, rows, col_widths)

    # SECTION 4: OLQ Expression & 4-Factor Conglomerate Bar Graphs
    pdf.draw_section_heading("Section 4", "Factor groups", min_follow_space=295.0)
    pdf.draw_olq_expression_bar_chart(recurring_olqs)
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
        title_size=10.5,
        body_size=9.2,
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

    # SECTION 5: Meaningful written flags only (exclude blank/time-constraint skips).
    def _is_pure_skip_flag(bh: dict[str, Any]) -> bool:
        resp_raw = str(bh.get("response_text") or bh.get("full_response") or "").strip()
        if not resp_raw or resp_raw == "[Skipped]":
            return True
        if word_count(resp_raw) == 0:
            return True
        obs_low = str(bh.get("observation") or "").lower()
        return (
            "has 0 word(s)" in obs_low
            or "below the minimum" in obs_low
            or "left blank" in obs_low
        )

    meaningful_flags = [b for b in flagged_items if not _is_pure_skip_flag(b)]

    pdf.draw_section_heading("Section 5", "Flags", min_follow_space=70.0)
    if meaningful_flags:
        for b in meaningful_flags:
            item_tag = item_num_label.get(id(b), str(b.get("test_type") or ""))
            why = str(b.get("observation") or "").strip()
            interp = str(b.get("interpretation") or "").strip()
            rec = str(b.get("recommendation") or "").strip()
            detail = f"{why} {interp}".strip() if (why and interp and interp not in why) else (why or interp)
            needed_h = (
                pdf.measure_height(item_tag, CONTENT_W, 9.2)
                + (pdf.measure_height(detail, CONTENT_W, 8.8) + 2.0 if detail else 0.0)
                + (pdf.measure_height(f"Suggestion: {rec}", CONTENT_W, 8.6) + 5.0 if rec else 3.0)
                + 14.0
            )
            pdf.ensure_space(min(needed_h, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM))
            pdf.draw_text(
                item_tag,
                fontsize=9.2,
                color=RED_INK,
                fontname="hebo",
                gap_after=1.0,
                link=item_anchor.get(id(b)),
            )
            if detail:
                pdf.draw_text(detail, fontsize=8.8, color=INK, gap_after=1.5)
            if rec:
                pdf.draw_text(f"Suggestion: {rec}", fontsize=8.6, color=MUTED, gap_after=4.0)
            else:
                pdf.y += 2.5
    else:
        pdf.draw_text(
            "No written response showed a negative, avoidant, or contradictory pattern.",
            fontsize=9.0,
            color=MUTED,
        )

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
            needed_h = (
                pdf.measure_height(item_tag, CONTENT_W, 9.2)
                + (pdf.measure_height(advice, CONTENT_W, 8.8) + 4.0 if advice else 2.0)
                + 14.0
            )
            pdf.ensure_space(min(needed_h, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM))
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
        pdf.draw_section_heading(
            "Section 8",
            "Detailed analysis",
        )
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
            pdf.y += 14.5
        pdf.y += 12.0

        grouped: dict[str, list[dict[str, Any]]] = {k: [] for k in SECTION_ORDER}
        for bh in booklet_highlights:
            tt = str(bh.get("test_type", "")).upper()
            grouped.setdefault(tt, []).append(bh)

        drawn_test_sections = 0
        for tt in SECTION_ORDER:
            raw_items = grouped.get(tt) or []
            if not raw_items:
                continue
            if drawn_test_sections > 0:
                pdf.new_page()
            drawn_test_sections += 1
            # Merge duplicate evidence entries that belong to the same question/response
            # (fixes SDT parents/teachers/friends repeating as 01/02, 03/04, 05/06).
            items: list[dict[str, Any]] = []
            seen_keys: dict[str, dict[str, Any]] = {}
            for bh in raw_items:
                stim_key = str(bh.get("stimulus_text") or "").strip().lower()
                resp_key = str(bh.get("response_text") or bh.get("full_response") or "").strip().lower()
                resp_id = str(bh.get("response_id") or "").strip()
                merge_key = resp_id if (resp_id and tt == "SDT") else f"{stim_key}||{resp_key[:160]}"
                if merge_key in seen_keys:
                    acc = seen_keys[merge_key]
                    # Union OLQs with NO artificial cap
                    merged_olqs = list(acc.get("potential_olqs") or [])
                    for o in (bh.get("potential_olqs") or []):
                        os_str = str(o).strip()
                        if os_str and os_str not in merged_olqs:
                            merged_olqs.append(os_str)
                    acc["potential_olqs"] = merged_olqs
                    # Merge unique observations
                    new_obs = str(bh.get("observation") or "").strip()
                    if new_obs and new_obs not in str(acc.get("observation") or ""):
                        acc["observation"] = (
                            f"{acc['observation']} {new_obs}".strip()
                            if acc.get("observation")
                            else new_obs
                        )
                    # Merge unique recommendations
                    new_rec = str(bh.get("recommendation") or "").strip()
                    if new_rec and new_rec not in str(acc.get("recommendation") or ""):
                        acc["recommendation"] = (
                            f"{acc['recommendation']} {new_rec}".strip()
                            if acc.get("recommendation")
                            else new_rec
                        )
                    # Merge quoted snippets so sentence highlighting covers every tagged evidence quote
                    q_list = list(acc.get("_quoted_list") or [])
                    nq = str(bh.get("quoted_text") or "").strip()
                    if nq and nq not in q_list:
                        q_list.append(nq)
                    acc["_quoted_list"] = q_list
                    # Prefer green if any evidence for this response is constructive; preserve red if purely red
                    cur_col = str(acc.get("color", "yellow")).lower()
                    new_col = str(bh.get("color", "yellow")).lower()
                    if new_col == "green" and cur_col != "red":
                        acc["color"] = "green"
                    elif new_col == "red" and cur_col == "yellow":
                        acc["color"] = "red"
                    if not acc.get("media_url") and bh.get("media_url"):
                        acc["media_url"] = bh.get("media_url")
                else:
                    copy_bh = dict(bh)
                    copy_bh["potential_olqs"] = [
                        str(o).strip() for o in (bh.get("potential_olqs") or []) if str(o).strip()
                    ]
                    first_q = str(bh.get("quoted_text") or "").strip()
                    copy_bh["_quoted_list"] = [first_q] if first_q else []
                    seen_keys[merge_key] = copy_bh
                    items.append(copy_bh)

            pdf.ensure_space(240.0 if tt == "TAT" else 150.0)
            pdf.draw_text(SECTION_TITLES.get(tt, tt), fontsize=13.5, color=ACCENT, fontname="hebo", gap_after=2.0)
            pdf.draw_divider(gap_before=0.0, gap_after=10.0, color=LINE, width=0.9)
            tat_images = _prefetch_tat_images(items) if tt == "TAT" else {}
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
                quoted_list = [str(q).strip() for q in (bh.get("_quoted_list") or []) if str(q).strip()]
                quoted_txt = " ".join(quoted_list) if quoted_list else str(bh.get("quoted_text") or "")
                obs = str(bh.get("observation") or "").strip()
                raw_rec = str(bh.get("recommendation") or "").strip()
                words_preview = word_count(resp_txt if resp_txt != "[Skipped]" else "")
                rec = raw_rec
                if not rec and tt == "TAT" and words_preview > 0 and words_preview < 100:
                    rec = (
                        f"Your story is short ({words_preview} words). Build out the middle step: "
                        "how the protagonist assesses the obstacle, takes one concrete step, and verifies the outcome (aim for 100 to 150 words)."
                    )
                if not rec and color_key in ("yellow", "red") and words_preview > 0:
                    rec = advice_for_response(tt, resp_txt, "", color_key)
                olqs = ", ".join(dict.fromkeys(str(o) for o in (bh.get("potential_olqs") or []) if str(o).strip()))

                img_bytes: bytes | None = None
                if tt == "TAT":
                    tat_fname = _resolve_tat_filename(bh.get("media_url"), bh.get("stimulus_text"))
                    if tat_fname:
                        img_bytes = tat_images.get(tat_fname)

                block_h = (
                    pdf.measure_height(f"{idx:02d}   {stim}", CONTENT_W, 11.0)
                    + (180.0 if img_bytes else 0.0)
                    + pdf.measure_height(resp_txt, CONTENT_W, 9.2)
                    + (pdf.measure_height(obs, CONTENT_W, 9.0) + 4.0 if obs else 0.0)
                    + (pdf.measure_height(rec, CONTENT_W, 8.8) + 4.0 if rec else 0.0)
                    + (pdf.measure_height(f"OLQs: {olqs}", CONTENT_W, 8.5) + 4.0 if olqs else 0.0)
                    + 28.0
                )
                pdf.ensure_space(min(block_h, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM))
                pdf.mark_anchor(f"{tt}-{idx:02d}")
                pdf.draw_text(
                    f"{idx:02d}   {stim}",
                    fontsize=11.0,
                    color=INK,
                    fontname="hebo",
                    gap_after=1.0,
                )
                if img_bytes:
                    img_w = 250.0
                    img_h = 168.0
                    pdf.ensure_space(img_h + 12.0)
                    frame = pymupdf.Rect(MARGIN_X, pdf.y, MARGIN_X + img_w, pdf.y + img_h)
                    pdf.page.draw_rect(frame, color=LINE, fill=(0.97, 0.97, 0.96), width=0.6)
                    try:
                        pdf.page.insert_image(frame, stream=img_bytes, keep_proportion=True)
                    except Exception:
                        pdf.draw_text("Picture could not be placed.", fontsize=8.5, color=MUTED, gap_after=4.0)
                    pdf.y += img_h + 8.0

                words = word_count(resp_txt if resp_txt != "[Skipped]" else "")
                sentences = paint_sentences(resp_txt, color_key, quoted_txt, tt)
                pdf.draw_marked_sentences(sentences)

                if tt == "TAT":
                    colors = [mark for _sentence, mark in sentences]
                    if words == 0:
                        theme = "Not written"
                    elif "red" in colors and "green" in colors:
                        theme = "Mixed"
                    else:
                        theme = theme_rating(colors[0] if colors else "yellow", words)
                    pdf.draw_text(f"Theme: {theme}", fontsize=9.0, color=INK, fontname="hebo", gap_after=2.0)
                    if obs:
                        pdf.draw_text(f"Analysis: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if words < 100 or words > 150:
                        length_line = (
                            f"Length: {words} words. A story should be 100 to 150 words."
                            if words < 100
                            else f"Length: {words} words. Keep the story inside 150 words."
                        )
                        pdf.draw_text(length_line, fontsize=8.5, color=MUTED, gap_after=2.0)
                    if olqs:
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    if rec:
                        pdf.draw_text(f"Improvement: {rec}", fontsize=8.8, color=MUTED, gap_after=2.0)
                elif tt == "SDT":
                    if olqs:
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    if obs:
                        pdf.draw_text(f"Analysis: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if rec:
                        pdf.draw_text(f"Improvement: {rec}", fontsize=8.8, color=MUTED, gap_after=2.0)
                elif tt == "WAT":
                    if obs:
                        pdf.draw_text(f"Analysis: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if olqs:
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    if rec:
                        pdf.draw_text(f"Suggestion: {rec}", fontsize=8.8, color=MUTED, gap_after=2.0)
                else:
                    if obs:
                        pdf.draw_text(f"Analysis: {obs}", fontsize=9.0, color=INK, gap_after=2.0)
                    if olqs:
                        pdf.draw_text(f"OLQs: {olqs}", fontsize=8.5, color=ACCENT, fontname="hebo", gap_after=2.0)
                    if rec:
                        pdf.draw_text(f"Suggestion: {rec}", fontsize=8.8, color=MUTED, gap_after=2.0)

                pdf.draw_divider(gap_before=3.0, gap_after=7.0)

    # SECTION 9: Brief, qualitative conclusion and way forward (no raw counts or numbers).
    pdf.draw_section_heading("Section 9", "Conclusion and way forward", min_follow_space=110.0)
    focus_names = ", ".join(seen_habits) if seen_habits else "clear, grounded action across every test"
    shown_names = ", ".join((exhibited_list + less_exhibited_list)[:4]) or "practical judgement in isolated responses"
    pdf.draw_text(
        f"Overall, your responses come across strongest in {shown_names}, leaning most toward {strongest_factor[0]}. "
        f"The main area ready for growth is {weakest_factor[0]}.",
        fontsize=9.5,
        color=INK,
        gap_after=5.0,
    )
    pdf.draw_text(
        f"To improve from here, carry your practical mindset consistently into every test and focus on bringing out {focus_names} "
        "through specific, realistic actions rather than general claims. Use the analysis, suggestions, and habits above as your working guide before the next attempt.",
        fontsize=9.5,
        color=INK,
        gap_after=9.0,
    )
    pdf.draw_highlighted_content(
        '"We are what we repeatedly do. Excellence, then, is not an act, but a habit." - Will Durant (on Aristotle)',
        ink_bg=(0.92, 0.96, 0.94),
        fontsize=9.5,
    )

    return pdf.finalize()
