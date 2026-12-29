"""Real SSB OIR question bank built directly from `All original oir.pdf`.

All legacy synthetic/procedural generators have been removed. Sets follow the
original booklet's question numbering (starting a new set whenever numbering
ends/resets or a new test header begins) and serve crisp WebP scans of the
original booklet pages so every non-verbal cube, diagram, and figure stays
faithful to the source.
"""

from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

_OIR_DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "oir"
_MANIFEST_PATH = _OIR_DATA_DIR / "oir_booklet_sets.json"
_PAGES_DIR = _OIR_DATA_DIR / "pages"
_ANSWER_KEYS_DIR = _OIR_DATA_DIR / "answer_keys"

_SAFE_PAGE_RE = re.compile(r"^p\d{4}\.webp$")
_SAFE_KEY_RE = re.compile(r"^ak_p\d{4}\.webp$")


_DEFAULT_R2_OIR_PAGES = "https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev/media/oir/pages"
_DEFAULT_R2_OIR_KEYS = "https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev/media/oir/answer_keys"


def _resolve_media_url(raw_url: str) -> str:
    """Resolve OIR booklet page images from OIR_MEDIA_BASE_URL (or default R2 public URL)."""
    override = os.getenv("OIR_MEDIA_BASE_URL", "").strip().rstrip("/") or _DEFAULT_R2_OIR_PAGES
    filename = raw_url.rsplit("/", 1)[-1]
    return f"{override}/{filename}"


@lru_cache(maxsize=1)
def _load_manifest() -> dict[str, Any]:
    if not _MANIFEST_PATH.exists():
        return {
            "source_pdf": "All original oir.pdf",
            "total_pdf_pages": 0,
            "unique_sets": 0,
            "unique_pages": 0,
            "duplicate_pages_skipped": 0,
            "answer_key_pages": [],
            "total_questions": 0,
            "sets": [],
        }
    with open(_MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def get_oir_page_path(filename: str) -> Path | None:
    """Safely resolve a rendered booklet page WebP inside backend/data/oir/pages."""
    if not _SAFE_PAGE_RE.match(filename):
        return None
    candidate = (_PAGES_DIR / filename).resolve()
    try:
        candidate.relative_to(_PAGES_DIR.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def get_oir_answer_key_path(filename: str) -> Path | None:
    """Safely resolve a rendered answer key WebP inside backend/data/oir/answer_keys."""
    if not _SAFE_KEY_RE.match(filename):
        return None
    candidate = (_ANSWER_KEYS_DIR / filename).resolve()
    try:
        candidate.relative_to(_ANSWER_KEYS_DIR.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def list_oir_answer_keys() -> list[dict[str, Any]]:
    manifest = _load_manifest()
    override = os.getenv("OIR_ANSWER_KEYS_BASE_URL", "").strip().rstrip("/") or _DEFAULT_R2_OIR_KEYS
    return [
        {
            "page": pno,
            "filename": f"ak_p{pno:04d}.webp",
            "url": f"{override}/ak_p{pno:04d}.webp",
        }
        for pno in manifest.get("answer_key_pages", [])
    ]


def get_oir_bank_summary() -> dict[str, Any]:
    manifest = _load_manifest()
    return {
        "source_pdf": manifest.get("source_pdf", "All original oir.pdf"),
        "total_pdf_pages": manifest.get("total_pdf_pages", 0),
        "unique_sets": manifest.get("unique_sets", 0),
        "unique_pages": manifest.get("unique_pages", 0),
        "duplicate_pages_skipped": manifest.get("duplicate_pages_skipped", 0),
        "total_questions": manifest.get("total_questions", 0),
        "answer_key_pages": manifest.get("answer_key_pages", []),
    }


def list_oir_sets() -> list[dict[str, Any]]:
    manifest = _load_manifest()
    return [
        {
            "set_number": s["set_number"],
            "title": s["title"],
            "source_header": s.get("source_header"),
            "page_range": s.get("page_range", ""),
            "total_questions": s["total_questions"],
            "total_minutes": s["total_minutes"],
            "booklet_1_count": s["total_questions"],
            "booklet_2_count": 0,
            "booklet_1_minutes": s["total_minutes"],
            "booklet_2_minutes": 0,
            "has_verified_keys": bool(s.get("has_verified_keys", False)),
        }
        for s in manifest.get("sets", [])
    ]


def _format_question(q: dict[str, Any], include_answer: bool) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": q["id"],
        "number": q["number"],
        "booklet_number": q.get("booklet_number", q["number"]),
        "booklet": 1,
        "page": q.get("page"),
        "category": q.get("category", "General Reasoning"),
        "prompt": q.get("prompt", ""),
        "options": q.get("options", ["Option 1", "Option 2", "Option 3", "Option 4"]),
        "image_url": _resolve_media_url(q["image_url"]) if q.get("image_url") else None,
        "has_answer_key": bool(q.get("has_answer_key", False)),
    }
    if include_answer:
        item["correct_index"] = q.get("correct_index")
        item["explanation"] = q.get("explanation", "")
    return item


def get_oir_set(set_number: int, include_answers: bool = False) -> dict[str, Any] | None:
    manifest = _load_manifest()
    sets = manifest.get("sets", [])
    raw = next((s for s in sets if s["set_number"] == set_number), None)
    if raw is None:
        return None
    formatted = [_format_question(q, include_answer=include_answers) for q in raw.get("questions", [])]
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "source_header": raw.get("source_header"),
        "page_range": raw.get("page_range", ""),
        "source_pages": raw.get("source_pages", []),
        "total_questions": raw["total_questions"],
        "total_minutes": raw["total_minutes"],
        "booklet_1_minutes": raw["total_minutes"],
        "booklet_2_minutes": 0,
        "marking": raw.get("marking", "+1 mark each, no negative marking"),
        "target_pace": raw.get("target_pace", "~20 seconds per question"),
        "has_verified_keys": bool(raw.get("has_verified_keys", False)),
        "booklet_1": formatted,
        "booklet_2": [],
    }


def _oir_band(pct: float, graded_count: int) -> tuple[str, str]:
    if graded_count == 0:
        return (
            "Practice Complete",
            "Review your marked responses alongside the scanned booklet pages and attached Answer Key sheets.",
        )
    if pct >= 90:
        return "OIR 1", "Excellent speed and accuracy across the set."
    if pct >= 75:
        return "OIR 2", "Strong performance. Tighten any slower question types."
    if pct >= 60:
        return "OIR 3", "Solid base. Keep pushing toward ~20 seconds per question."
    if pct >= 45:
        return "OIR 4", "Developing. Practise series, cubes, and classification shortcuts."
    return "OIR 5", "Build accuracy first, then work up to full target pace."


def score_oir_set(set_number: int, answers: dict[str, int]) -> dict[str, Any] | None:
    raw = get_oir_set(set_number, include_answers=True)
    if raw is None:
        return None

    all_q = raw["booklet_1"]
    correct = 0
    incorrect = 0
    unanswered = 0
    ungraded = 0
    graded_total = 0
    by_cat: dict[str, dict[str, int]] = {}
    review: list[dict[str, Any]] = []

    for q in all_q:
        cat = q["category"]
        bucket = by_cat.setdefault(cat, {"correct": 0, "total": 0})
        bucket["total"] += 1
        selected = answers.get(q["id"])
        correct_idx = q.get("correct_index")
        has_key = correct_idx is not None and bool(q.get("has_answer_key"))

        if selected is None:
            unanswered += 1
            is_correct = False
        elif not has_key:
            ungraded += 1
            is_correct = False
        else:
            graded_total += 1
            is_correct = selected == correct_idx
            if is_correct:
                correct += 1
                bucket["correct"] += 1
            else:
                incorrect += 1

        review.append(
            {
                "id": q["id"],
                "number": q["number"],
                "booklet_number": q.get("booklet_number", q["number"]),
                "booklet": 1,
                "page": q.get("page"),
                "category": cat,
                "prompt": q["prompt"],
                "options": q["options"],
                "image_url": q.get("image_url"),
                "selected_index": selected,
                "correct_index": correct_idx,
                "has_answer_key": has_key,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
            }
        )

    total = len(all_q)
    pct = round((correct / graded_total) * 100, 1) if graded_total else 0.0
    band, band_note = _oir_band(pct, graded_total)
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "page_range": raw.get("page_range", ""),
        "total": total,
        "graded_total": graded_total,
        "correct": correct,
        "incorrect": incorrect,
        "unanswered": unanswered,
        "ungraded": ungraded,
        "booklet_1_score": correct,
        "booklet_1_total": total,
        "booklet_2_score": 0,
        "booklet_2_total": 0,
        "percentage": pct,
        "oir_band": band,
        "band_note": band_note,
        "category_breakdown": [
            {"category": cat, "correct": d["correct"], "total": d["total"]}
            for cat, d in sorted(by_cat.items())
        ],
        "review": review,
    }
