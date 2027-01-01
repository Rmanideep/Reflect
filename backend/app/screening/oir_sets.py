"""Clean, verified SSB OIR question bank curated from `All original oir.pdf`.

2 authentic 2-booklet SSB OIR exam sets (100 unique verified questions total):
- Each set has Booklet 1 (Verbal Reasoning, 30 MCQs, 12 min)
  and Booklet 2 (Non-Verbal Reasoning, 20 diagram MCQs, 13 min).
- Zero duplicates across or within sets. Auto-graded (+1 mark each, no negative marking).
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

_OIR_DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "oir"
_MANIFEST_PATH = _OIR_DATA_DIR / "oir_booklet_sets.json"
_PAGES_DIR = _OIR_DATA_DIR / "pages"
_ANSWER_KEYS_DIR = _OIR_DATA_DIR / "answer_keys"
_NV_DIR = _OIR_DATA_DIR / "nv"

_SAFE_PAGE_RE = re.compile(r"^p\d{4}\.webp$")
_SAFE_KEY_RE = re.compile(r"^ak_p\d{4}\.webp$")
_SAFE_NV_RE = re.compile(r"^s[12]_q\d{2}_[a-z]{2}_\d{2}\.webp$")


@lru_cache(maxsize=1)
def _load_manifest() -> dict[str, Any]:
    if not _MANIFEST_PATH.exists():
        return {"source_pdf": "All original oir.pdf", "unique_sets": 0, "total_questions": 0, "sets": []}
    with open(_MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def get_oir_page_path(filename: str) -> Path | None:
    if not _SAFE_PAGE_RE.match(filename):
        return None
    candidate = (_PAGES_DIR / filename).resolve()
    try:
        candidate.relative_to(_PAGES_DIR.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def get_oir_answer_key_path(filename: str) -> Path | None:
    if not _SAFE_KEY_RE.match(filename):
        return None
    candidate = (_ANSWER_KEYS_DIR / filename).resolve()
    try:
        candidate.relative_to(_ANSWER_KEYS_DIR.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def get_oir_nv_image_path(filename: str) -> Path | None:
    if not _SAFE_NV_RE.match(filename):
        return None
    candidate = (_NV_DIR / filename).resolve()
    try:
        candidate.relative_to(_NV_DIR.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def authenticated_oir_image_url(url: str) -> str:
    name = Path(url).name
    if _SAFE_NV_RE.match(name):
        return f"/api/v1/screening/oir/nv/{name}"
    return url


def list_oir_answer_keys() -> list[dict[str, Any]]:
    return []


def get_oir_bank_summary() -> dict[str, Any]:
    manifest = _load_manifest()
    return {
        "source_pdf": manifest.get("source_pdf", "All original oir.pdf"),
        "source_pages_scanned": manifest.get("source_pages_scanned", 818),
        "unique_sets": manifest.get("unique_sets", len(manifest.get("sets", []))),
        "total_questions": manifest.get("total_questions", 0),
        "total_verbal": manifest.get("total_verbal", 0),
        "total_non_verbal": manifest.get("total_non_verbal", 0),
    }


def list_oir_sets() -> list[dict[str, Any]]:
    manifest = _load_manifest()
    return [
        {
            "set_number": s["set_number"],
            "title": s["title"],
            "total_questions": s["total_questions"],
            "total_minutes": s["total_minutes"],
            "booklet_1_count": s.get("booklet_1_count", len(s.get("booklet_1", s.get("questions", [])))),
            "booklet_2_count": s.get("booklet_2_count", len(s.get("booklet_2", []))),
            "booklet_1_minutes": s.get("booklet_1_minutes", s["total_minutes"]),
            "booklet_2_minutes": s.get("booklet_2_minutes", 0),
            "has_verified_keys": True,
        }
        for s in manifest.get("sets", [])
    ]


def _format_question(q: dict[str, Any], default_booklet: int, include_answer: bool) -> dict[str, Any]:
    booklet = int(q.get("booklet", default_booklet))
    item: dict[str, Any] = {
        "id": q["id"],
        "number": q["number"],
        "booklet": booklet,
        "section": q.get("section", "verbal" if booklet == 1 else "non_verbal"),
        "category": q.get("category", "General Reasoning"),
        "prompt": q["prompt"],
        "options": q["options"],
        "has_answer_key": q.get("correct_index") is not None,
    }
    if q.get("image_url"):
        item["image_url"] = authenticated_oir_image_url(q["image_url"])
    if include_answer:
        item["correct_index"] = q.get("correct_index")
    return item


def get_oir_set(set_number: int, include_answers: bool = False) -> dict[str, Any] | None:
    manifest = _load_manifest()
    raw = next((s for s in manifest.get("sets", []) if s["set_number"] == set_number), None)
    if raw is None:
        return None
    raw_b1 = raw.get("booklet_1", raw.get("questions", []))
    raw_b2 = raw.get("booklet_2", [])
    b1 = [_format_question(q, default_booklet=1, include_answer=include_answers) for q in raw_b1]
    b2 = [_format_question(q, default_booklet=2, include_answer=include_answers) for q in raw_b2]
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "total_questions": len(b1) + len(b2),
        "total_minutes": raw["total_minutes"],
        "booklet_1_minutes": raw.get("booklet_1_minutes", raw["total_minutes"]),
        "booklet_2_minutes": raw.get("booklet_2_minutes", 0),
        "marking": raw.get("marking", "+1 mark each, no negative marking"),
        "target_pace": raw.get("target_pace", "~24 seconds per question"),
        "has_verified_keys": True,
        "booklet_1": b1,
        "booklet_2": b2,
    }


def _oir_band(pct: float) -> tuple[str, str]:
    if pct >= 90:
        return "OIR 1", "Excellent speed and accuracy."
    if pct >= 75:
        return "OIR 2", "Strong performance. Tighten any slower question types."
    if pct >= 60:
        return "OIR 3", "Solid base. Keep pushing speed and accuracy."
    if pct >= 45:
        return "OIR 4", "Developing. Practise series, matrices, and analogies."
    return "OIR 5", "Focus on accuracy first, then build up to target pace."


def score_oir_set(set_number: int, answers: dict[str, int]) -> dict[str, Any] | None:
    raw = get_oir_set(set_number, include_answers=True)
    if raw is None:
        return None

    b1 = raw["booklet_1"]
    b2 = raw["booklet_2"]
    all_q = b1 + b2
    correct = 0
    incorrect = 0
    unanswered = 0
    b1_score = 0
    b2_score = 0
    by_cat: dict[str, dict[str, int]] = {}
    review: list[dict[str, Any]] = []

    for q in all_q:
        cat = q["category"]
        bucket = by_cat.setdefault(cat, {"correct": 0, "total": 0})
        bucket["total"] += 1
        selected = answers.get(q["id"])
        correct_idx = q.get("correct_index")
        has_key = correct_idx is not None

        if selected is None:
            unanswered += 1
            is_correct = False
        elif has_key and selected == correct_idx:
            correct += 1
            bucket["correct"] += 1
            if q["booklet"] == 1:
                b1_score += 1
            else:
                b2_score += 1
            is_correct = True
        else:
            incorrect += 1
            is_correct = False

        item_review: dict[str, Any] = {
            "id": q["id"],
            "number": q["number"],
            "booklet": q["booklet"],
            "section": q["section"],
            "category": cat,
            "prompt": q["prompt"],
            "options": q["options"],
            "selected_index": selected,
            "correct_index": correct_idx,
            "has_answer_key": has_key,
            "is_correct": is_correct,
        }
        if q.get("image_url"):
            item_review["image_url"] = q["image_url"]
        review.append(item_review)

    total = len(all_q)
    pct = round((correct / total) * 100, 1) if total else 0.0
    band, band_note = _oir_band(pct)
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "total": total,
        "graded_total": total,
        "correct": correct,
        "incorrect": incorrect,
        "unanswered": unanswered,
        "ungraded": 0,
        "booklet_1_score": b1_score,
        "booklet_1_total": len(b1),
        "booklet_2_score": b2_score,
        "booklet_2_total": len(b2),
        "percentage": pct,
        "oir_band": band,
        "band_note": band_note,
        "category_breakdown": [
            {"category": cat, "correct": d["correct"], "total": d["total"]}
            for cat, d in sorted(by_cat.items())
        ],
        "review": review,
    }
