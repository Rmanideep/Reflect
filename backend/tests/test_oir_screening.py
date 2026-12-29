"""Tests for the booklet-based OIR screening bank."""

from __future__ import annotations

from app.screening.oir_sets import (
    get_oir_answer_key_path,
    get_oir_bank_summary,
    get_oir_page_path,
    get_oir_set,
    list_oir_answer_keys,
    list_oir_sets,
    score_oir_set,
)


def test_bank_summary_and_sets_loaded():
    summary = get_oir_bank_summary()
    sets = list_oir_sets()

    assert summary["source_pdf"] == "All original oir.pdf"
    assert summary["unique_sets"] == len(sets)
    assert len(sets) == 38
    assert summary["total_questions"] == sum(s["total_questions"] for s in sets)
    assert summary["total_questions"] > 0


def test_set_detail_uses_r2_image_urls():
    detail = get_oir_set(1, include_answers=False)
    assert detail is not None
    assert detail["set_number"] == 1
    assert len(detail["booklet_1"]) == detail["total_questions"]
    assert detail["booklet_2"] == []

    q0 = detail["booklet_1"][0]
    assert q0["image_url"].startswith("https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev/media/oir/pages/")
    assert q0["image_url"].endswith(".webp")
    assert "correct_index" not in q0


def test_answer_keys_use_r2_urls():
    keys = list_oir_answer_keys()
    assert len(keys) == 4
    assert [k["page"] for k in keys] == [518, 520, 519, 521]
    for k in keys:
        assert k["url"].startswith("https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev/media/oir/answer_keys/")
        assert k["url"].endswith(".webp")


def test_unknown_set_returns_none():
    assert get_oir_set(0) is None
    assert get_oir_set(999) is None
    assert score_oir_set(999, {}) is None


def test_score_unkeyed_questions_marks_ungraded_not_wrong():
    detail = get_oir_set(1, include_answers=False)
    assert detail is not None
    q0 = detail["booklet_1"][0]

    res = score_oir_set(1, {q0["id"]: 0})
    assert res is not None
    assert res["total"] == len(detail["booklet_1"])
    assert res["graded_total"] == 0
    assert res["ungraded"] == 1
    assert res["incorrect"] == 0
    assert res["unanswered"] == res["total"] - 1
    assert res["oir_band"] == "Practice Complete"


def test_page_and_key_path_reject_traversal():
    assert get_oir_page_path("../secrets.txt") is None
    assert get_oir_page_path("p0001.png") is None
    assert get_oir_answer_key_path("../../etc/passwd") is None
    assert get_oir_answer_key_path("ak_p0001.jpg") is None
