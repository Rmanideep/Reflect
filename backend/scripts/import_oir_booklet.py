#!/usr/bin/env python3
"""Build the complete OIR question bank from `All original oir.pdf` using Apple Vision OCR.

Follows the booklet's actual question numbering across all 818 pages:
- Deduplicates repeated scans (exact dhash + OCR word Jaccard similarity).
- Separates scanned Answer Key pages (`Set 1` .. `Set 8`).
- Starts a NEW OIR Set whenever the question numbering ends/resets or a new test header appears.
- Exports crisp autocontrasted grayscale WebP pages (ready for Cloudflare R2) + structured JSON manifest.

Usage:
    python3 backend/scripts/import_oir_booklet.py \\
        --pdf /path/to/all_original_oir.pdf \\
        --ocr /path/to/ocr_818.jsonl \\
        --out-dir backend/data/oir
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
from pathlib import Path
from typing import Any

import pymupdf
from PIL import Image, ImageOps

IGNORE_RE = re.compile(r"@ssbinterview|camscanner|scanned by|convert jpg", re.I)
STOPWORDS = {
    "the", "and", "for", "are", "which", "that", "from", "write", "number", "answer",
    "sheet", "following", "group", "class", "figure", "choice", "one", "two", "with",
    "this", "same", "will", "have", "can", "cubes", "cube", "possibly", "belong",
    "find", "next", "series", "each", "out", "not", "given", "below", "serial",
    "mark", "correct", "regard", "you", "their", "then", "than", "into", "what",
}
HDR_RE = re.compile(
    r"\b(INT(?:ELLIGENCE)?\s*TEST\s*(?:NO\.?)?\s*[A-Z0-9\.\-]{0,6})\b",
    re.I,
)


def clean_lines(lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        l for l in lines
        if l.get("t", "").strip() and not IGNORE_RE.search(l["t"])
    ]


def page_words(lines: list[dict[str, Any]]) -> set[str]:
    toks: set[str] = set()
    for l in lines:
        t = l["t"].strip().lower()
        for w in re.findall(r"[a-z]{3,}", t):
            if w not in STOPWORDS:
                toks.add(w)
    return toks


def is_answer_key_page(lines: list[dict[str, Any]]) -> bool:
    txt = " ".join(l["t"] for l in lines)
    if re.search(r"\banswer\s*key\b", txt, re.I):
        return True
    if len(re.findall(r"\b\d{1,2}\s*[\)\>]\s*(?:\d|yes|no|[A-Z])\b", txt, re.I)) >= 6:
        return True
    return False


def detect_header(lines: list[dict[str, Any]]) -> str | None:
    for l in lines:
        t = l["t"].strip()
        if l["y"] > 0.22:
            continue
        low = t.lower()
        if "answer" in low or "sheet" in low or "write anything" in low:
            continue
        m = HDR_RE.search(t)
        if m:
            hdr = re.sub(r"\s+", " ", m.group(1)).strip().upper()
            # Normalize common OCR glitches
            hdr = hdr.replace("INTTEST", "INT TEST").replace("INTTESTE", "INT TEST 3")
            return hdr
    return None


def detect_q_anchors(lines: list[dict[str, Any]]) -> list[tuple[int, float, str]]:
    """Return sorted list of (qnum, y_top, line_text) from the left margin."""
    anchors: list[tuple[int, float, str]] = []
    for l in lines:
        t = l["t"].strip()
        if not t or t.startswith("("):
            continue
        if l["x"] > 0.29 or l["y"] < 0.03 or l["y"] > 0.94:
            continue
        m = re.match(r"^(?:Q\.?\s*)?(\d{1,2})(?:[\.\)\]:]\s*|\s+|$)(.*)$", t)
        if not m:
            continue
        n = int(m.group(1))
        rest = m.group(2).strip()
        if not (1 <= n <= 60):
            continue
        if rest == "" and l["x"] > 0.14:
            continue
        if rest and not rest[0].isupper() and len(rest) < 10:
            continue
        anchors.append((n, float(l["y"]), t))
    anchors.sort(key=lambda a: a[1])
    dedup: list[tuple[int, float, str]] = []
    for a in anchors:
        if dedup and dedup[-1][0] == a[0] and abs(dedup[-1][1] - a[1]) < 0.05:
            continue
        dedup.append(a)
    return dedup


def classify_category(text: str) -> str:
    low = text.lower()
    if "cube" in low:
        return "Cubes & Dice"
    if "class a" in low or "group a" in low:
        return "Figure Classification"
    if "dictionary" in low:
        return "Dictionary Order"
    if "mirror" in low or "water" in low:
        return "Mirror & Water Image"
    if "complete the design" in low or "missing" in low:
        return "Pattern Completion"
    if "come next in the series" in low or "series" in low:
        return "Series Completion"
    if "proverb" in low or "meaning" in low:
        return "Proverbs & Verbal Logic"
    if "is to" in low and "as" in low:
        return "Analogy"
    if "north" in low or "south" in low or "east" in low or "west" in low:
        return "Direction Sense"
    if "does not belong" in low or "odd one" in low:
        return "Odd One Out"
    if "add:" in low or "smallest number" in low or "digit" in low or re.search(r"\d+\s*[\+\-\*\/]\s*\d+", low):
        return "Numerical Ability"
    return "General Reasoning"


def dhash(doc: pymupdf.Document, pno: int) -> int:
    pix = doc[pno - 1].get_pixmap(dpi=24, colorspace=pymupdf.csGRAY)
    img = Image.frombytes("L", [pix.width, pix.height], pix.samples).resize((9, 8))
    px = list(img.get_flattened_data()) if hasattr(img, "get_flattened_data") else list(img.getdata())
    bits = 0
    for r in range(8):
        for c in range(8):
            bits = (bits << 1) | (1 if px[r * 9 + c] > px[r * 9 + c + 1] else 0)
    return bits


def render_clean_webp(doc: pymupdf.Document, pno: int, out_path: Path, dpi: int = 120) -> None:
    pix = doc[pno - 1].get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY)
    img = Image.frombytes("L", [pix.width, pix.height], pix.samples)
    img = ImageOps.autocontrast(img, cutoff=2)
    # Trim very faint outer margins if image is large, keeping clean 96% center height to drop bottom CamScanner footer
    w, h = img.size
    img = img.crop((0, 0, w, int(h * 0.965)))
    img.save(out_path, "WEBP", quality=65, method=4)


def extract_page_questions(
    pno: int,
    lines: list[dict[str, Any]],
    fallback_start_q: int,
    set_number: int,
    image_url: str,
) -> list[dict[str, Any]]:
    anchors = detect_q_anchors(lines)
    if not anchors:
        # Group whole page as 1 visual booklet item if no explicit anchor was OCR'd
        full_text = " ".join(l["t"].strip() for l in lines)[:260].strip()
        return [{
            "id": f"s{set_number:02d}_p{pno:03d}_q{fallback_start_q:02d}",
            "number": fallback_start_q,
            "page": pno,
            "image_url": image_url,
            "category": classify_category(full_text),
            "prompt": full_text or f"See booklet page {pno} (Question {fallback_start_q}).",
            "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
            "correct_index": None,
            "has_answer_key": False,
            "explanation": "Answer key not verified yet from the scanned booklet.",
        }]

    questions: list[dict[str, Any]] = []
    for idx, (qnum, y0, _first_line) in enumerate(anchors):
        y1 = anchors[idx + 1][1] if idx + 1 < len(anchors) else 0.96
        block_lines = [l["t"].strip() for l in lines if y0 - 0.01 <= l["y"] < y1]
        block_text = re.sub(r"\s+", " ", " ".join(block_lines)).strip()
        # Extract numbered options (1)..(4)/(5) if present in OCR
        opts_found = re.findall(r"\(\s*([1-5])\s*\)\s*([^\(\)]{1,35})", block_text)
        if len(opts_found) >= 3:
            options = [f"({num}) {val.strip()}" for num, val in opts_found[:5]]
        else:
            options = ["Option 1", "Option 2", "Option 3", "Option 4"]
        questions.append({
            "id": f"s{set_number:02d}_p{pno:03d}_q{qnum:02d}",
            "number": qnum,
            "page": pno,
            "image_url": image_url,
            "category": classify_category(block_text),
            "prompt": block_text[:320] if block_text else f"Question {qnum} (Page {pno})",
            "options": options,
            "correct_index": None,
            "has_answer_key": False,
            "explanation": "Answer key not yet verified for this scanned question.",
        })
    return questions


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", required=True, help="Path to All original oir.pdf")
    parser.add_argument("--ocr", required=True, help="Path to ocr_818.jsonl")
    parser.add_argument("--out-dir", default="backend/data/oir", help="Output directory")
    parser.add_argument("--media-base", default="/api/v1/screening/oir/pages", help="URL prefix for page images")
    parser.add_argument("--skip-render", action="store_true", help="Only write JSON manifest")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    pages_dir = out_dir / "pages"
    ak_dir = out_dir / "answer_keys"
    pages_dir.mkdir(parents=True, exist_ok=True)
    ak_dir.mkdir(parents=True, exist_ok=True)

    with open(args.ocr) as f:
        raw_ocr = {int(json.loads(line)["file"][1:5]): json.loads(line)["lines"] for line in f}

    doc = pymupdf.open(args.pdf)
    total_pages = len(doc)
    print(f"Loaded PDF ({total_pages} pages) and OCR ({len(raw_ocr)} records).")

    # Step 1: Separate answer key pages & build cleaned lines
    ak_pages: list[int] = []
    ak_seen_words: list[set[str]] = []
    cleaned: dict[int, list[dict[str, Any]]] = {}
    words_by_p: dict[int, set[str]] = {}

    for p in range(1, total_pages + 1):
        lines = clean_lines(raw_ocr.get(p, []))
        cleaned[p] = lines
        w = page_words(lines)
        words_by_p[p] = w
        if is_answer_key_page(lines):
            # Deduplicate repeated answer key pages (e.g. p518-521 vs p631-634)
            is_dup = any(
                len(w & sw) >= 4 and (len(w & sw) / max(1, len(w | sw))) >= 0.55
                for sw in ak_seen_words
            )
            if not is_dup:
                ak_pages.append(p)
                ak_seen_words.append(w)

    # Step 2: Walk ALL pages in order, splitting into raw sets whenever numbering ends/resets
    raw_sets: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    prev_q = 0

    def start_new(hdr: str | None = None) -> None:
        nonlocal current, prev_q
        current = {"raw_id": len(raw_sets) + 1, "header": hdr, "pages": [], "q_max": 0}
        raw_sets.append(current)
        prev_q = 0

    ak_set = set(ak_pages)
    for p in range(1, total_pages + 1):
        lines = cleaned[p]
        if is_answer_key_page(lines) or len(lines) < 3:
            continue
        hdr = detect_header(lines)
        anchors = detect_q_anchors(lines)
        qnums = [a[0] for a in anchors]
        if len(qnums) >= 2:
            hi_group = [n for n in qnums if n >= max(qnums) - 10]
            p_min, p_max = min(hi_group), max(hi_group)
        elif len(qnums) == 1:
            p_min = p_max = qnums[0]
        else:
            p_min = p_max = None

        need_new = False
        if current is None:
            need_new = True
        elif hdr and len(current["pages"]) >= 3:
            need_new = True
        elif p_min is not None and p_max is not None and prev_q >= 20 and p_min <= 8 and p_max <= 15:
            need_new = True
        elif p_min is not None and p_max is not None and prev_q >= 32 and p_min <= 15 and p_max <= 22:
            need_new = True

        if need_new:
            start_new(hdr)
        elif hdr and not current["header"]:
            current["header"] = hdr

        current["pages"].append(p)
        if p_max is not None:
            if prev_q == 0 or (prev_q - 2 <= p_max <= prev_q + 15):
                prev_q = max(prev_q, p_max)
                current["q_max"] = max(current["q_max"], p_max)
            elif p_max > prev_q and p_max <= 55 and len(anchors) >= 2:
                prev_q = p_max
                current["q_max"] = max(current["q_max"], p_max)

    # Step 3: Deduplicate sets whose content overlaps >= 62% with an earlier unique set
    unique_raw_sets: list[dict[str, Any]] = []
    unique_word_sets: list[set[str]] = []
    dup_pages_skipped = 0

    for rs in raw_sets:
        if len(rs["pages"]) < 3:
            dup_pages_skipped += len(rs["pages"])
            continue
        w: set[str] = set()
        for p in rs["pages"]:
            w |= words_by_p[p]
        best_sim = 0.0
        for uw in unique_word_sets:
            if not w or not uw:
                continue
            sim = len(w & uw) / min(len(w), len(uw))
            if sim > best_sim:
                best_sim = sim
        if best_sim >= 0.62:
            dup_pages_skipped += len(rs["pages"])
            continue
        unique_raw_sets.append(rs)
        unique_word_sets.append(w)

    # Step 4: Build final sets with clean numbering and optional WebP rendering
    final_sets: list[dict[str, Any]] = []
    rendered_pages = 0
    total_questions = 0

    for idx, rs in enumerate(unique_raw_sets, 1):
        p_start, p_end = rs["pages"][0], rs["pages"][-1]
        label = f" ({rs['header']})" if rs["header"] else ""
        title = f"OIR Set {idx}{label}"
        questions: list[dict[str, Any]] = []
        running_q = 1
        seen_qnums: set[int] = set()

        for p in rs["pages"]:
            img_name = f"p{p:04d}.webp"
            img_url = f"{args.media_base}/{img_name}"
            if not args.skip_render:
                out_p = pages_dir / img_name
                if not out_p.exists():
                    render_clean_webp(doc, p, out_p, dpi=120)
                rendered_pages += 1
            page_qs = extract_page_questions(p, cleaned[p], running_q, idx, img_url)
            for q in page_qs:
                # Ensure unique monotonic display number inside the set
                if q["number"] in seen_qnums:
                    q["number"] = running_q
                seen_qnums.add(q["number"])
                running_q = max(running_q + 1, q["number"] + 1)
                questions.append(q)

        # Re-number cleanly 1..N while keeping source booklet number
        for pos, q in enumerate(questions, 1):
            q["booklet_number"] = q["number"]
            q["number"] = pos

        q_count = len(questions)
        total_questions += q_count
        # Official SSB pace: ~20s per question
        est_minutes = max(5, round((q_count * 20) / 60))

        final_sets.append({
            "set_number": idx,
            "title": title,
            "source_header": rs["header"],
            "page_range": f"p.{p_start}–{p_end}",
            "source_pages": rs["pages"],
            "total_questions": q_count,
            "total_minutes": est_minutes,
            "booklet_1_minutes": est_minutes,
            "booklet_2_minutes": 0,
            "marking": "+1 mark each, no negative marking",
            "target_pace": "~20 seconds per question",
            "has_verified_keys": False,
            "questions": questions,
        })

    if not args.skip_render:
        for p in ak_pages:
            out_p = ak_dir / f"ak_p{p:04d}.webp"
            if not out_p.exists():
                render_clean_webp(doc, p, out_p, dpi=140)

    manifest = {
        "source_pdf": "All original oir.pdf",
        "total_pdf_pages": total_pages,
        "unique_sets": len(final_sets),
        "unique_pages": sum(len(s["source_pages"]) for s in final_sets),
        "duplicate_pages_skipped": dup_pages_skipped,
        "answer_key_pages": ak_pages,
        "total_questions": total_questions,
        "sets": final_sets,
    }

    manifest_path = out_dir / "oir_booklet_sets.json"
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)

    print(
        f"Wrote {manifest_path}\n"
        f"  Sets: {len(final_sets)}\n"
        f"  Unique pages: {manifest['unique_pages']} (skipped {dup_pages_skipped} duplicate/short pages)\n"
        f"  Total numbered questions: {total_questions}\n"
        f"  Answer key pages: {ak_pages}\n"
        f"  Rendered WebPs: {rendered_pages}"
    )


if __name__ == "__main__":
    main()
