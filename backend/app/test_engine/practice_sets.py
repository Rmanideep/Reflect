"""Fixed practice sets built from the stimulus bank.

Every candidate of the same gender sees the same Set N. Sets follow the test engine's
balance rules: TAT has 1 negative + 1 hazy + 9 normal/moderate pictures and the blank
slide; WAT has 59 words with negatives capped at a third plus 1 repeated word; SRT
has 60 situations; SDT has the 5 canonical questions. WAT and SRT sets are numbered
batch by batch (set_label), so a new batch adds sets after the existing ones.
"""

from collections import Counter
from dataclasses import dataclass
import hashlib
import random

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models.test_engine import TestContent
from app.test_engine.schemas import TestCode

TAT_SET_PICTURES = 9
WAT_SET_UNIQUE_WORDS = 59
WAT_DUPLICATE_GAP = 20
SRT_SET_SIZE = 60
# Stimuli without a set_label (seeded from the original CSV) belong to the first batch.
FIRST_EDITION = "set-01"


@dataclass
class PracticeSet:
    number: int
    items: list[TestContent]

    def composition(self) -> dict[str, int]:
        counts = Counter(_category(item) for item in self.items)
        return dict(sorted(counts.items()))


def _category(item: TestContent) -> str:
    tags = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
    return str(tags.get("category") or "uncategorized").strip().lower()


def _gender_focus(item: TestContent) -> str:
    tags = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
    value = str(tags.get("gender_focus", "neutral")).strip().lower()
    return value if value in {"male", "female", "neutral"} else "neutral"


def _stable_key(item: TestContent) -> str:
    tags = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
    # Reworded stimuli keep the key of their original text, so their set does not change.
    original = tags.get("original_text")
    raw = item.media_url or " ".join(str(original or item.prompt_text or "").lower().split())
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _unique_sorted(items: list[TestContent]) -> list[TestContent]:
    seen: dict[str, TestContent] = {}
    for item in items:
        seen.setdefault(_stable_key(item), item)
    return [seen[k] for k in sorted(seen)]


def _even_merge(*pools: list[TestContent]) -> list[TestContent]:
    """Interleave pools in proportion to their sizes so every chunk gets a fair share."""
    ranked: list[tuple[float, int, TestContent]] = []
    for pool_idx, pool in enumerate(pools):
        for idx, item in enumerate(pool):
            ranked.append(((idx + 0.5) / len(pool), pool_idx, item))
    ranked.sort(key=lambda r: (r[0], r[1]))
    return [item for _, _, item in ranked]


def _shuffled(items: list[TestContent], seed: str) -> list[TestContent]:
    out = list(items)
    random.Random(seed).shuffle(out)
    return out


def _tat_sets(candidates: list[TestContent], gender: str, blank: TestContent | None) -> list[PracticeSet]:
    allowed = {gender, "neutral"}
    pool = _unique_sorted(
        [c for c in candidates if c.media_url and _gender_focus(c) in allowed and _category(c) != "blank"]
    )
    by_cat: dict[str, list[TestContent]] = {}
    for item in pool:
        by_cat.setdefault(_category(item), []).append(item)
    negatives = by_cat.pop("negative", [])
    hazy = by_cat.pop("hazy", [])
    core = _even_merge(by_cat.pop("normal", []), by_cat.pop("moderate", []), *by_cat.values())

    sets: list[PracticeSet] = []
    for number, start in enumerate(range(0, len(core) - TAT_SET_PICTURES + 1, TAT_SET_PICTURES), start=1):
        pictures = list(core[start : start + TAT_SET_PICTURES])
        if negatives:
            pictures.append(negatives[(number - 1) % len(negatives)])
        if hazy:
            pictures.append(hazy[(number - 1) % len(hazy)])
        items = _shuffled(pictures, f"TAT-{gender}-{number}")
        if blank is not None:
            items.append(blank)
        sets.append(PracticeSet(number=number, items=items))
    return sets


def _wat_sets(candidates: list[TestContent]) -> list[PracticeSet]:
    pool = _unique_sorted(candidates)
    by_cat: dict[str, list[TestContent]] = {}
    for item in pool:
        by_cat.setdefault(_category(item), []).append(item)
    negatives = by_cat.pop("negative", [])
    others = _even_merge(*[by_cat[k] for k in sorted(by_cat)])

    max_neg = WAT_SET_UNIQUE_WORDS // 3
    set_count = len(pool) // WAT_SET_UNIQUE_WORDS
    if set_count == 0:
        return []
    neg_per_set = min(max_neg, len(negatives) // set_count)
    other_per_set = WAT_SET_UNIQUE_WORDS - neg_per_set
    set_count = min(set_count, len(others) // other_per_set) if other_per_set else set_count

    sets: list[PracticeSet] = []
    for idx in range(set_count):
        number = idx + 1
        words = others[idx * other_per_set : (number) * other_per_set]
        words += negatives[idx * neg_per_set : number * neg_per_set]
        words = _shuffled(words, f"WAT-{number}")
        anchor = next(
            (i for i, w in enumerate(words[: len(words) // 3]) if _category(w) != "negative"),
            0,
        )
        words.insert(min(len(words), anchor + WAT_DUPLICATE_GAP), words[anchor])
        sets.append(PracticeSet(number=number, items=words))
    return sets


def _srt_sets(candidates: list[TestContent]) -> list[PracticeSet]:
    pool = _unique_sorted(candidates)
    return [
        PracticeSet(number=idx + 1, items=pool[start : start + SRT_SET_SIZE])
        for idx, start in enumerate(range(0, len(pool) - SRT_SET_SIZE + 1, SRT_SET_SIZE))
    ]


def _edition(item: TestContent) -> str:
    return (item.set_label or "").strip().lower() or FIRST_EDITION


def _by_edition(candidates: list[TestContent], build) -> list[PracticeSet]:
    """Build sets per stimulus batch so adding a batch never reshuffles earlier sets."""
    editions: dict[str, list[TestContent]] = {}
    for item in candidates:
        editions.setdefault(_edition(item), []).append(item)
    sets: list[PracticeSet] = []
    for label in sorted(editions):
        for practice_set in build(editions[label]):
            sets.append(PracticeSet(number=len(sets) + 1, items=practice_set.items))
    return sets


def build_practice_sets(
    test_type: TestCode,
    candidates: list[TestContent],
    gender: str | None = None,
    tat_blank: TestContent | None = None,
) -> list[PracticeSet]:
    """All practice sets for a test type from active stimuli (TAT needs the candidate gender)."""
    if test_type == "TAT":
        return _tat_sets(candidates, gender or "neutral", tat_blank)
    if test_type == "WAT":
        return _by_edition(candidates, _wat_sets)
    if test_type == "SRT":
        return _by_edition(candidates, _srt_sets)
    if candidates:
        return [PracticeSet(number=1, items=list(candidates))]
    return []


def load_practice_sets(db: Session, test_type: TestCode, gender: str | None) -> list[PracticeSet]:
    """Load active stimuli for a test type and split them into fixed practice sets."""
    from app.test_engine import service

    type_row = service._get_test_type(db, test_type)
    stmt = (
        select(TestContent)
        .where(TestContent.test_type_id == type_row.id, TestContent.is_active.is_(True))
        .order_by(TestContent.created_at.asc())
    )
    candidates = list(db.scalars(stmt).all())
    blank = None
    if test_type == "TAT":
        candidates = service.annotated_tat_candidates(candidates)
        blank = service._ensure_tat_blank_slide(db, type_row.id)
    return build_practice_sets(test_type, candidates, gender, blank)
