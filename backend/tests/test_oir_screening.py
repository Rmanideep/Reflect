"""Tests for the clean, verified, auto-graded OIR question bank."""

from __future__ import annotations

from app.screening.oir_sets import (
    get_oir_bank_summary,
    get_oir_nv_image_path,
    get_oir_set,
    list_oir_answer_keys,
    list_oir_sets,
    score_oir_set,
)


def test_bank_summary_and_sets_loaded():
    summary = get_oir_bank_summary()
    sets = list_oir_sets()

    assert summary["unique_sets"] == 4
    assert len(sets) == 4
    assert summary["total_questions"] == 100
    assert all(s["total_questions"] == 25 for s in sets)
    assert all(s["has_verified_keys"] is True for s in sets)


def test_set_detail_strips_answers():
    detail = get_oir_set(1, include_answers=False)
    assert detail is not None
    assert len(detail["booklet_1"]) == 25
    assert detail["booklet_2"] == []
    for q in detail["booklet_1"]:
        assert len(q["options"]) == 4
        assert "correct_index" not in q


def test_answer_keys_endpoint_is_empty():
    assert list_oir_answer_keys() == []


def test_unknown_set_returns_none():
    assert get_oir_set(0) is None
    assert get_oir_set(99) is None
    assert score_oir_set(99, {}) is None


def test_score_grades_right_wrong_and_unanswered():
    detail = get_oir_set(1, include_answers=True)
    assert detail is not None
    q0, q1 = detail["booklet_1"][0], detail["booklet_1"][1]
    wrong_idx = (q1["correct_index"] + 1) % 4

    res = score_oir_set(1, {q0["id"]: q0["correct_index"], q1["id"]: wrong_idx})
    assert res is not None
    assert res["total"] == 25
    assert res["correct"] == 1
    assert res["incorrect"] == 1
    assert res["unanswered"] == 23
    assert res["ungraded"] == 0
    assert res["percentage"] == 4.0


def test_nv_diagrams_use_authenticated_urls():
    detail = get_oir_set(1, include_answers=False)
    assert detail is not None
    diagrams = [q for q in detail["booklet_2"] if q.get("image_url")]
    assert diagrams
    for question in diagrams:
        assert question["image_url"].startswith("/api/v1/screening/oir/nv/")
        filename = question["image_url"].rsplit("/", 1)[-1]
        assert get_oir_nv_image_path(filename) is not None
