"""Clean, verified SSB OIR question bank curated from `All original oir.pdf`.

4 balanced sets of 25 MCQs each (100 total verified verbal & reasoning questions),
properly categorized and auto-graded (+1 mark each, no negative marking).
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

_SAFE_PAGE_RE = re.compile(r"^p\d{4}\.webp$")
_SAFE_KEY_RE = re.compile(r"^ak_p\d{4}\.webp$")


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


def list_oir_answer_keys() -> list[dict[str, Any]]:
    return []


def get_oir_bank_summary() -> dict[str, Any]:
    manifest = _load_manifest()
    return {
        "source_pdf": manifest.get("source_pdf", "All original oir.pdf"),
        "unique_sets": manifest.get("unique_sets", len(manifest.get("sets", []))),
        "total_questions": manifest.get("total_questions", 0),
    }


def list_oir_sets() -> list[dict[str, Any]]:
    manifest = _load_manifest()
    return [
        {
            "set_number": s["set_number"],
            "title": s["title"],
            "total_questions": s["total_questions"],
            "total_minutes": s["total_minutes"],
            "booklet_1_count": s["total_questions"],
            "booklet_2_count": 0,
            "booklet_1_minutes": s["total_minutes"],
            "booklet_2_minutes": 0,
            "has_verified_keys": True,
        }
        for s in manifest.get("sets", [])
    ]


def _format_question(q: dict[str, Any], include_answer: bool) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": q["id"],
        "number": q["number"],
        "booklet": 1,
        "category": q.get("category", "General Reasoning"),
        "prompt": q["prompt"],
        "options": q["options"],
        "has_answer_key": q.get("correct_index") is not None,
    }
    if include_answer:
        item["correct_index"] = q.get("correct_index")
    return item


def get_oir_set(set_number: int, include_answers: bool = False) -> dict[str, Any] | None:
    manifest = _load_manifest()
    raw = next((s for s in manifest.get("sets", []) if s["set_number"] == set_number), None)
    if raw is None:
        return None
    formatted = [_format_question(q, include_answer=include_answers) for q in raw.get("questions", [])]
    return {
        "set_number": raw["set_number"],
        "title": raw["title"],
        "total_questions": raw["total_questions"],
        "total_minutes": raw["total_minutes"],
        "booklet_1_minutes": raw["total_minutes"],
        "booklet_2_minutes": 0,
        "marking": raw.get("marking", "+1 mark each, no negative marking"),
        "target_pace": raw.get("target_pace", "~24 seconds per question"),
        "has_verified_keys": True,
        "booklet_1": formatted,
        "booklet_2": [],
    }


def _oir_band(pct: float) -> tuple[str, str]:
    if pct >= 90:
        return "OIR 1", "Excellent speed and accuracy."
    if pct >= 75:
        return "OIR 2", "Strong performance. Tighten any slower question types."
    if pct >= 60:
        return "OIR 3", "Solid base. Keep pushing speed and accuracy."
    if pct >= 45:
        return "OIR 4", "Developing. Practise series, analogies, and coding."
    return "OIR 5", "Focus on accuracy first, then build up to target pace."


def score_oir_set(set_number: int, answers: dict[str, int]) -> dict[str, Any] | None:
    raw = get_oir_set(set_number, include_answers=True)
    if raw is None:
        return None

    all_q = raw["booklet_1"]
    correct = 0
    incorrect = 0
    unanswered = 0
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
            is_correct = True
        else:
            incorrect += 1
            is_correct = False

        review.append(
            {
                "id": q["id"],
                "number": q["number"],
                "booklet": 1,
                "category": cat,
                "prompt": q["prompt"],
                "options": q["options"],
                "selected_index": selected,
                "correct_index": correct_idx,
                "has_answer_key": has_key,
                "is_correct": is_correct,
            }
        )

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
