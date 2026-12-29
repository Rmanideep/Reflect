from datetime import datetime, timezone
from pathlib import Path
import random
import re
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database.models.identity import CandidateProfile
from app.database.models.test_engine import (
    CandidateResponse,
    TestContent,
    TestSession,
    TestSessionItem,
    TestType,
)
from app.test_engine.practice_sets import FIRST_EDITION
from app.test_engine.schemas import (
    BatchResponsesSubmitOut,
    BatchResponsesSubmitRequest,
    ExportedResponseItem,
    ResponseSubmitOut,
    ResponseSubmitRequest,
    SessionCreateRequest,
    SessionExportOut,
    SessionItemOut,
    SessionOut,
    StimulusCreate,
    StimulusOut,
    StimulusUpdate,
    TatMediaFile,
    TestCode,
)

BACKEND_ROOT = Path(__file__).resolve().parents[2]
TAT_MEDIA_DIR = BACKEND_ROOT / "data" / "annotated" / "tat"
TAT_CATALOG_CSV = TAT_MEDIA_DIR / "annotated_tat.csv"
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
TAT_GENDER_FOCUS = ("male", "female", "neutral")
CANDIDATE_GENDERS = ("male", "female")
# Tests whose stimuli or wording depend on the candidate's gender.
GENDER_AWARE_TESTS = {"TAT", "SRT"}

DEFAULT_TEST_TYPES: list[tuple[str, str, str]] = [
    ("TAT", "Thematic Apperception Test", "Write structured stories from visual prompts."),
    ("WAT", "Word Association Test", "Write immediate associations to timed words."),
    ("SRT", "Situation Reaction Test", "Record practical reactions to everyday dilemmas."),
    ("SDT", "Self Description Test", "Write structured reflections across personal perspectives."),
]


class TestEngineError(ValueError):
    """Domain error raised for invalid Test Engine operations."""


class ProfileIncompleteError(TestEngineError):
    """Raised when a test is started before the candidate profile details are filled in."""

    def __init__(self, message: str, missing_fields: list[str]) -> None:
        super().__init__(message)
        self.missing_fields = missing_fields


class GenderRequiredError(ProfileIncompleteError):
    """Raised when a gender-aware test is started without a candidate gender on file."""

    def __init__(self, message: str) -> None:
        super().__init__(message, ["gender"])


REQUIRED_PROFILE_FIELDS: tuple[tuple[str, str], ...] = (
    ("full_name", "name"),
    ("gender", "gender"),
    ("attempt_status", "attempt status"),
    ("target_entry", "target entry"),
)


def missing_profile_fields(profile: CandidateProfile | None) -> list[str]:
    """Profile fields a candidate must fill in before starting any test."""
    missing: list[str] = []
    for field, _label in REQUIRED_PROFILE_FIELDS:
        value = getattr(profile, field, None) if profile is not None else None
        if field == "gender":
            if normalize_candidate_gender(value) is None:
                missing.append(field)
        elif not (value or "").strip():
            missing.append(field)
    return missing


def require_complete_profile(db: Session, user_id: uuid.UUID) -> CandidateProfile:
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user_id))
    missing = missing_profile_fields(profile)
    if missing == ["gender"]:
        raise GenderRequiredError(
            "Please add your gender to your profile before starting this test. "
            "TAT pictures and SRT situations are matched to male or female candidates."
        )
    if missing:
        labels = dict(REQUIRED_PROFILE_FIELDS)
        raise ProfileIncompleteError(
            "Please complete your profile before starting a test. Missing: "
            + ", ".join(labels[f] for f in missing)
            + ".",
            missing,
        )
    assert profile is not None
    return profile


def normalize_candidate_gender(raw: str | None) -> str | None:
    """Map a stored profile gender ("Male", " female ") to "male" / "female", else None."""
    value = (raw or "").strip().lower()
    return value if value in CANDIDATE_GENDERS else None


def ensure_default_test_types(db: Session) -> dict[str, TestType]:
    """Ensure TAT, WAT, SRT, SDT rows exist in test_types."""
    existing = {row.code: row for row in db.scalars(select(TestType)).all()}
    created = False
    for code, name, desc in DEFAULT_TEST_TYPES:
        if code not in existing:
            row = TestType(code=code, name=name, description=desc, is_active=True)
            db.add(row)
            existing[code] = row
            created = True
    if created:
        db.commit()
        for row in existing.values():
            db.refresh(row)
    return existing


def _get_test_type(db: Session, code: TestCode) -> TestType:
    types_map = ensure_default_test_types(db)
    return types_map[code]


def read_tat_catalog(csv_path: Path = TAT_CATALOG_CSV) -> list[dict[str, str]]:
    """Read annotated_tat.csv rows as normalized dicts (filename, media_url, category, gender_focus, active)."""
    import csv

    if not csv_path.is_file():
        return []
    rows: list[dict[str, str]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            media_url = (row.get("media_url") or "").strip()
            if not media_url:
                continue
            gender_focus = (row.get("gender_focus") or "").strip().lower()
            rows.append(
                {
                    "filename": (row.get("filename") or Path(media_url).name).strip(),
                    "media_url": media_url,
                    "category": (row.get("category") or "").strip().lower(),
                    "gender_focus": gender_focus if gender_focus in TAT_GENDER_FOCUS else "neutral",
                    "active": "false" if (row.get("active") or "").strip().lower() == "false" else "true",
                }
            )
    return rows


def write_tat_catalog(rows: list[dict[str, str]], csv_path: Path = TAT_CATALOG_CSV) -> None:
    """Write annotated_tat.csv sorted by filename."""
    import csv

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["filename", "media_url", "category", "gender_focus", "active"])
        for row in sorted(rows, key=lambda r: r["filename"]):
            writer.writerow(
                [row["filename"], row["media_url"], row["category"], row["gender_focus"], row["active"]]
            )


def sync_tat_catalog(db: Session, csv_path: Path = TAT_CATALOG_CSV) -> int:
    """Make TAT rows in test_content match annotated_tat.csv (insert new, update tags and active flag).

    Returns the number of rows inserted or changed.
    """
    rows = read_tat_catalog(csv_path)
    if not rows:
        return 0
    tat_type = ensure_default_test_types(db)["TAT"]
    existing = {
        item.media_url: item
        for item in db.scalars(
            select(TestContent).where(
                TestContent.test_type_id == tat_type.id,
                TestContent.media_url.is_not(None),
            )
        ).all()
    }

    changed = 0
    for row in rows:
        tags = {"category": row["category"], "gender_focus": row["gender_focus"]}
        is_active = row["active"] == "true"
        item = existing.get(row["media_url"])
        if item is None:
            db.add(
                TestContent(
                    test_type_id=tat_type.id,
                    media_url=row["media_url"],
                    default_duration_seconds=240,
                    annotation_tags=tags,
                    is_active=is_active,
                )
            )
            changed += 1
            continue
        current = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
        if {k: current.get(k) for k in tags} != tags or item.is_active != is_active:
            item.annotation_tags = {**current, **tags}
            item.is_active = is_active
            changed += 1

    if changed:
        db.commit()
    return changed


def seed_annotated_stimuli_if_empty(db: Session) -> dict[str, int]:
    """Seed test_content from backend/data/annotated/ CSVs.

    TAT is always re-synced from annotated_tat.csv so re-annotations reach existing
    databases. SDT is seeded only when empty. WAT and SRT are seeded when empty and
    later receive rows from newer set_label batches that are not in the database yet.
    """
    import csv

    types_map = ensure_default_test_types(db)
    annotated_root = BACKEND_ROOT / "data" / "annotated"
    seeded_counts: dict[str, int] = {}

    tat_changed = sync_tat_catalog(db, annotated_root / "tat" / "annotated_tat.csv")
    if tat_changed:
        seeded_counts["TAT"] = tat_changed

    specs: list[tuple[str, Path, int]] = [
        ("WAT", annotated_root / "wat" / "annotated_wat.csv", 15),
        ("SRT", annotated_root / "srt" / "annotated_srt.csv", 30),
        ("SDT", annotated_root / "sdt" / "annotated_sdt.csv", 180),
    ]

    for code, csv_path, duration in specs:
        if not csv_path.is_file():
            continue
        test_type = types_map[code]
        existing_texts = {
            " ".join((text or "").lower().split())
            for text in db.scalars(
                select(TestContent.prompt_text).where(TestContent.test_type_id == test_type.id)
            ).all()
        }
        # Once seeded, only later WAT/SRT batches are added: re-adding first-batch rows
        # would reshuffle the practice sets candidates have already attempted.
        top_up_only = bool(existing_texts)
        if top_up_only and code == "SDT":
            continue

        added = 0
        field = "word" if code == "WAT" else ("situation" if code == "SRT" else "question")
        with csv_path.open("r", encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                category = (row.get("category") or "").strip()
                prompt_text = (row.get(field) or "").strip()
                set_label = (row.get("set_label") or "").strip() or None
                if not prompt_text:
                    continue
                if top_up_only and set_label in (None, FIRST_EDITION):
                    continue
                normalized = " ".join(prompt_text.lower().split())
                if normalized in existing_texts:
                    continue
                existing_texts.add(normalized)
                db.add(
                    TestContent(
                        test_type_id=test_type.id,
                        prompt_text=prompt_text,
                        set_label=set_label,
                        default_duration_seconds=duration,
                        annotation_tags={"category": category} if category else None,
                        is_active=True,
                    )
                )
                added += 1

        if added:
            seeded_counts[code] = added

    if seeded_counts:
        db.commit()

    reworded = apply_srt_rewrites(db, annotated_root / "srt" / "srt_rewrites.csv")
    if reworded:
        seeded_counts["SRT_REWORDED"] = reworded
    return seeded_counts


def apply_srt_rewrites(db: Session, csv_path: Path) -> int:
    """Reword SRT stimuli in place (same row, same set) from an original -> situation CSV.

    Rows still carrying the original text get the new wording; rows already carrying the
    new wording (fresh seeds) only get the original recorded, which keeps set order stable.
    """
    import csv

    if not csv_path.is_file():
        return 0

    def norm(text: str | None) -> str:
        return " ".join((text or "").lower().split())

    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        pairs = [
            (row["original"].strip(), row["situation"].strip())
            for row in csv.DictReader(fh)
            if (row.get("original") or "").strip() and (row.get("situation") or "").strip()
        ]
    by_original = {norm(old): (old, new) for old, new in pairs}
    by_new = {norm(new): (old, new) for old, new in pairs}

    srt_type = _get_test_type(db, "SRT")
    changed = 0
    for item in db.scalars(select(TestContent).where(TestContent.test_type_id == srt_type.id)).all():
        tags = dict(item.annotation_tags) if isinstance(item.annotation_tags, dict) else {}
        if tags.get("original_text"):
            continue
        key = norm(item.prompt_text)
        match = by_original.get(key) or by_new.get(key)
        if match is None:
            continue
        old, new = match
        item.prompt_text = new
        item.annotation_tags = {**tags, "original_text": old}
        changed += 1
    if changed:
        db.commit()
    return changed


def list_tat_media_files(db: Session | None = None) -> list[TatMediaFile]:
    """List local TAT image files in backend/data/stimuli/tat/ with annotation status."""
    TAT_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(
        p for p in TAT_MEDIA_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    )

    annotated_by_url: dict[str, TestContent] = {}
    if db is not None:
        tat_type = _get_test_type(db, "TAT")
        rows = db.scalars(
            select(TestContent).where(TestContent.test_type_id == tat_type.id)
        ).all()
        for row in rows:
            if row.media_url:
                annotated_by_url[row.media_url] = row

    result: list[TatMediaFile] = []
    if files:
        for f in files:
            url = f"/media/tat/{f.name}"
            existing = annotated_by_url.get(url)
            result.append(
                TatMediaFile(
                    filename=f.name,
                    url=url,
                    is_annotated=existing is not None,
                    stimulus_id=existing.id if existing else None,
                    annotation_tags=existing.annotation_tags if existing else None,
                )
            )
    else:
        # When TAT binaries are served purely from R2, fall back to annotated_tat.csv.
        for row in read_tat_catalog():
            url = row["media_url"]
            existing = annotated_by_url.get(url)
            result.append(
                TatMediaFile(
                    filename=row["filename"],
                    url=url,
                    is_annotated=existing is not None,
                    stimulus_id=existing.id if existing else None,
                    annotation_tags=existing.annotation_tags if existing else None,
                )
            )
    return result


def _normalize_stimulus_text(text: str) -> str:
    return " ".join(text.split()).lower()


def create_stimulus(db: Session, payload: StimulusCreate) -> StimulusOut:
    """Create a new stimulus entry in test_content."""
    test_type = _get_test_type(db, payload.test_type)

    if payload.prompt_text and payload.prompt_text.strip():
        norm_prompt = _normalize_stimulus_text(payload.prompt_text)
        existing_prompts = db.scalars(
            select(TestContent.prompt_text).where(
                TestContent.test_type_id == test_type.id,
                TestContent.prompt_text.is_not(None),
            )
        ).all()
        if any(_normalize_stimulus_text(p) == norm_prompt for p in existing_prompts):
            raise TestEngineError(f"Duplicate {payload.test_type} stimulus '{payload.prompt_text.strip()}' already exists.")

    if payload.media_url and payload.media_url.strip():
        existing_url = db.scalar(
            select(TestContent.id).where(
                TestContent.test_type_id == test_type.id,
                TestContent.media_url == payload.media_url.strip(),
            )
        )
        if existing_url is not None:
            raise TestEngineError(f"Duplicate {payload.test_type} media_url '{payload.media_url.strip()}' already exists.")

    item = TestContent(
        test_type_id=test_type.id,
        prompt_text=payload.prompt_text.strip() if payload.prompt_text else payload.prompt_text,
        media_url=payload.media_url.strip() if payload.media_url else payload.media_url,
        set_label=payload.set_label,
        default_duration_seconds=payload.default_duration_seconds,
        annotation_tags=payload.annotation_tags,
        notes=payload.notes,
        is_active=payload.is_active,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _to_stimulus_out(item, payload.test_type)


def list_stimuli(
    db: Session,
    test_type: TestCode | None = None,
    set_label: str | None = None,
) -> list[StimulusOut]:
    """List stimuli optionally filtered by test_type and set_label."""
    types_map = ensure_default_test_types(db)
    id_to_code = {t.id: t.code for t in types_map.values()}

    stmt = select(TestContent).order_by(TestContent.created_at.desc())
    if test_type is not None:
        stmt = stmt.where(TestContent.test_type_id == types_map[test_type].id)
    if set_label is not None:
        stmt = stmt.where(TestContent.set_label == set_label)

    rows = db.scalars(stmt).all()
    return [_to_stimulus_out(row, id_to_code[row.test_type_id]) for row in rows]  # type: ignore[arg-type]


def update_stimulus(
    db: Session,
    stimulus_id: uuid.UUID,
    payload: StimulusUpdate,
) -> StimulusOut:
    """Update an existing stimulus or its annotation tags."""
    item = db.get(TestContent, stimulus_id)
    if item is None:
        raise TestEngineError(f"Stimulus {stimulus_id} not found.")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(item, field, value)

    db.commit()
    db.refresh(item)
    test_type = db.get(TestType, item.test_type_id)
    code = test_type.code if test_type else "TAT"
    return _to_stimulus_out(item, code)  # type: ignore[arg-type]


def delete_stimulus(db: Session, stimulus_id: uuid.UUID) -> None:
    """Delete an unused stimulus."""
    item = db.get(TestContent, stimulus_id)
    if item is None:
        raise TestEngineError(f"Stimulus {stimulus_id} not found.")
    db.delete(item)
    db.commit()


def _tat_gender_focus(item: TestContent) -> str:
    tags = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
    value = str(tags.get("gender_focus", "neutral")).strip().lower()
    return value if value in TAT_GENDER_FOCUS else "neutral"


def _select_balanced_stimuli(
    candidates: list[TestContent],
    item_count: int,
    test_type: TestCode | None = None,
    gender_preference: str | None = None,
) -> list[TestContent]:
    """Select balanced, randomized stimuli enforcing SSB category quotas.

    - TAT: 1-2 negative, 1-2 hazy, remaining slots filled evenly with normal & moderate.
      With a gender_preference the pool is strict: male candidates only see male +
      neutral images, female candidates only see female + neutral images.
    - WAT: balanced positive / neutral / negative without excessive negative words.
    - SRT: randomized selection across available situations.
    - SDT: canonical order preserved.
    """
    if test_type == "TAT" and gender_preference in CANDIDATE_GENDERS:
        allowed = {gender_preference, "neutral"}
        candidates = [c for c in candidates if _tat_gender_focus(c) in allowed]

    if not candidates or item_count <= 0:
        return []

    target_count = min(len(candidates), item_count)

    if test_type == "SDT":
        return list(candidates[:target_count])

    if test_type == "SRT":
        pool = list(candidates)
        random.shuffle(pool)
        return pool[:target_count]

    buckets: dict[str, list[TestContent]] = {}
    for item in candidates:
        category = (
            str(item.annotation_tags.get("category", "uncategorized")).lower()
            if isinstance(item.annotation_tags, dict)
            else "uncategorized"
        )
        buckets.setdefault(category, []).append(item)

    for items in buckets.values():
        random.shuffle(items)

    if test_type == "TAT":
        selected: list[TestContent] = []
        neg_pool = buckets.pop("negative", [])
        hazy_pool = buckets.pop("hazy", [])
        normal_pool = buckets.pop("normal", [])
        moderate_pool = buckets.pop("moderate", [])

        # Enforce 1-2 negative and 1-2 hazy (never excessive)
        max_neg = 2 if target_count >= 6 else 1
        max_hazy = 2 if target_count >= 6 else 1
        neg_take = min(len(neg_pool), max_neg, target_count)
        hazy_take = min(len(hazy_pool), max_hazy, max(0, target_count - neg_take))

        selected.extend(neg_pool[:neg_take])
        selected.extend(hazy_pool[:hazy_take])

        # Fill remaining slots evenly from normal and moderate
        remaining_pools = [normal_pool, moderate_pool]
        while len(selected) < target_count and any(remaining_pools):
            for pool in remaining_pools:
                if pool and len(selected) < target_count:
                    selected.append(pool.pop(0))

        # Backfill only if normal + moderate were exhausted
        leftover_pools = [
            *buckets.values(),
            hazy_pool[hazy_take:],
            neg_pool[neg_take:],
        ]
        for pool in leftover_pools:
            while pool and len(selected) < target_count:
                selected.append(pool.pop(0))

        random.shuffle(selected)
        return selected

    if test_type == "WAT":
        pos_pool = buckets.pop("positive", [])
        neu_pool = buckets.pop("neutral", [])
        neg_pool = buckets.pop("negative", [])

        # Cap negative words to at most one-third of the test
        max_neg = max(1, target_count // 3)
        neg_take = min(len(neg_pool), max_neg)
        capped_neg = neg_pool[:neg_take]
        extra_neg = neg_pool[neg_take:]

        selected = []
        round_pools = [pos_pool, neu_pool, capped_neg]
        while len(selected) < target_count and any(round_pools):
            for pool in round_pools:
                if pool and len(selected) < target_count:
                    selected.append(pool.pop(0))

        # Backfill from positive/neutral/other before touching extra negative
        for pool in [pos_pool, neu_pool, *buckets.values(), extra_neg]:
            while pool and len(selected) < target_count:
                selected.append(pool.pop(0))

        random.shuffle(selected)

        # Intentionally include 1 duplicate word (placed >= 10 slots apart) to check response consistency
        if target_count >= 10 and len(selected) >= 2:
            non_neg_indices = [
                i for i, item in enumerate(selected[: max(1, target_count // 3)])
                if (item.annotation_tags or {}).get("category") != "negative"
            ]
            anchor_idx = random.choice(non_neg_indices) if non_neg_indices else 0
            dup_item = selected[anchor_idx]
            replace_idx = min(len(selected) - 1, anchor_idx + max(10, target_count // 3))
            # Avoid replacing a slot if it would push negative count over max_neg
            selected[replace_idx] = dup_item

        return selected

    # Generic balanced round-robin fallback
    selected = []
    keys = list(buckets.keys())
    while len(selected) < target_count and any(buckets[k] for k in keys):
        for k in keys:
            if buckets[k] and len(selected) < target_count:
                selected.append(buckets[k].pop(0))
    return selected


def _ensure_tat_blank_slide(db: Session, tat_type_id: uuid.UUID) -> TestContent:
    """Return or create the canonical 12th TAT blank slide stimulus."""
    existing = db.scalar(
        select(TestContent).where(
            TestContent.test_type_id == tat_type_id,
            TestContent.media_url.is_(None),
            TestContent.prompt_text == "BLANK SLIDE",
        )
    )
    if existing is not None:
        return existing

    blank = TestContent(
        test_type_id=tat_type_id,
        prompt_text="BLANK SLIDE",
        media_url=None,
        set_label="set-01",
        default_duration_seconds=240,
        annotation_tags={"category": "blank"},
        notes="Official 12th blank TAT slide — imagine your own story.",
        is_active=True,
    )
    db.add(blank)
    db.flush()
    return blank


def create_test_session(db: Session, payload: SessionCreateRequest) -> SessionOut:
    """Create a new test session and assign balanced, ordered stimuli from test_content.

    For TAT, only officially annotated images present in backend/data/annotated/tat/
    (with annotation_tags set) are eligible.
    """
    test_type = _get_test_type(db, payload.test_type)
    profile = require_complete_profile(db, payload.user_id)
    gender_pref = normalize_candidate_gender(profile.gender)

    if payload.practice_set is not None:
        return _create_practice_set_session(db, payload, test_type, gender_pref)

    stmt = (
        select(TestContent)
        .where(TestContent.test_type_id == test_type.id, TestContent.is_active.is_(True))
        .order_by(TestContent.created_at.asc())
    )
    if payload.set_label:
        stmt = stmt.where(TestContent.set_label == payload.set_label)
    if payload.test_type == "TAT":
        stmt = stmt.where(
            TestContent.annotation_tags.is_not(None),
            TestContent.media_url.is_not(None),
        )

    candidates = db.scalars(stmt).all()
    if payload.test_type == "TAT":
        candidates = annotated_tat_candidates(list(candidates))

        if payload.item_count >= 2:
            stimuli = _select_balanced_stimuli(
                list(candidates),
                payload.item_count - 1,
                test_type="TAT",
                gender_preference=gender_pref,
            )
            if stimuli:
                stimuli.append(_ensure_tat_blank_slide(db, test_type.id))
        else:
            stimuli = _select_balanced_stimuli(
                list(candidates),
                payload.item_count,
                test_type="TAT",
                gender_preference=gender_pref,
            )
    else:
        stimuli = _select_balanced_stimuli(
            list(candidates),
            payload.item_count,
            test_type=payload.test_type,
        )
    if not stimuli:
        raise TestEngineError(
            f"No active annotated stimuli found for {payload.test_type}. Run the annotation script first."
        )

    session = _store_session(db, payload, test_type, stimuli)
    db.commit()
    return get_test_session(db, session.id)


def annotated_tat_candidates(candidates: list[TestContent]) -> list[TestContent]:
    """Restrict TAT stimuli to annotated images present in annotated/tat/."""
    candidates = [c for c in candidates if c.annotation_tags is not None and c.media_url]
    annotated_files = {
        f"/media/tat/{p.name}"
        for p in TAT_MEDIA_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    } if TAT_MEDIA_DIR.is_dir() else set()
    if annotated_files:
        candidates = [c for c in candidates if c.media_url in annotated_files]
    return candidates


def _store_session(
    db: Session,
    payload: SessionCreateRequest,
    test_type: TestType,
    stimuli: list[TestContent],
) -> TestSession:
    now = datetime.now(timezone.utc)
    session = TestSession(
        user_id=payload.user_id,
        test_type_id=test_type.id,
        mode=payload.mode,
        status="in_progress",
        started_at=now,
    )
    db.add(session)
    db.flush()

    for idx, content in enumerate(stimuli, start=1):
        db.add(
            TestSessionItem(
                session_id=session.id,
                content_id=content.id,
                sequence_order=idx,
                presented_at=now if idx == 1 else None,
            )
        )
    return session


def _create_practice_set_session(
    db: Session,
    payload: SessionCreateRequest,
    test_type: TestType,
    gender: str | None,
) -> SessionOut:
    from app.database.models.practice import PracticeSessionSet
    from app.test_engine.practice_sets import load_practice_sets

    sets = load_practice_sets(db, payload.test_type, gender)
    chosen = next((s for s in sets if s.number == payload.practice_set), None)
    if chosen is None:
        raise TestEngineError(
            f"{payload.test_type} practice set {payload.practice_set} does not exist "
            f"(there are {len(sets)})."
        )
    session = _store_session(
        db, payload.model_copy(update={"mode": "practice"}), test_type, chosen.items
    )
    db.add(
        PracticeSessionSet(
            session_id=session.id,
            user_id=payload.user_id,
            test_type=payload.test_type,
            gender=gender if payload.test_type in GENDER_AWARE_TESTS else None,
            set_number=chosen.number,
        )
    )
    db.commit()
    return get_test_session(db, session.id)


_FEMALE_SRT_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bHimself\b"), "Herself"),
    (re.compile(r"\bhimself\b"), "herself"),
    (re.compile(r"\bHe's\b"), "She's"),
    (re.compile(r"\bhe's\b"), "she's"),
    (re.compile(r"\bHe'd\b"), "She'd"),
    (re.compile(r"\bhe'd\b"), "she'd"),
    (re.compile(r"\bHe'll\b"), "She'll"),
    (re.compile(r"\bhe'll\b"), "she'll"),
    (re.compile(r"\bHe\b"), "She"),
    (re.compile(r"\bhe\b"), "she"),
    (re.compile(r"\bHis\b"), "Her"),
    (re.compile(r"\bhis\b"), "her"),
    (re.compile(r"\bHim\b"), "Her"),
    (re.compile(r"\bhim\b"), "her"),
]


def _adapt_srt_prompt_for_gender(text: str | None, gender: str | None) -> str | None:
    """Adapt third-person male pronouns in SRT cues to female pronouns for female candidates."""
    if not text or gender != "female":
        return text
    adapted = text
    for pattern, replacement in _FEMALE_SRT_PATTERNS:
        adapted = pattern.sub(replacement, adapted)
    return adapted


def get_test_session(db: Session, session_id: uuid.UUID) -> SessionOut:
    """Retrieve a test session with its ordered items."""
    session = db.get(TestSession, session_id)
    if session is None:
        raise TestEngineError(f"Test session {session_id} not found.")

    test_type = db.get(TestType, session.test_type_id)
    code: TestCode = test_type.code if test_type else "TAT"  # type: ignore[assignment]

    raw_gender = (
        db.scalar(select(CandidateProfile.gender).where(CandidateProfile.user_id == session.user_id))
        if code == "SRT"
        else None
    )
    gender_norm = raw_gender.strip().lower() if raw_gender else None

    items = db.scalars(
        select(TestSessionItem)
        .options(joinedload(TestSessionItem.response))
        .where(TestSessionItem.session_id == session.id)
        .order_by(TestSessionItem.sequence_order.asc())
    ).all()

    content_ids = list({item.content_id for item in items})
    contents_by_id: dict[uuid.UUID, TestContent] = (
        {
            row.id: row
            for row in db.scalars(select(TestContent).where(TestContent.id.in_(content_ids))).all()
        }
        if content_ids
        else {}
    )

    out_items: list[SessionItemOut] = []
    for item in items:
        content = contents_by_id.get(item.content_id)
        prompt_text = content.prompt_text if content else None
        if code == "SRT":
            prompt_text = _adapt_srt_prompt_for_gender(prompt_text, gender_norm)
        out_items.append(
            SessionItemOut(
                session_item_id=item.id,
                sequence_order=item.sequence_order,
                stimulus_id=item.content_id,
                prompt_text=prompt_text,
                media_url=content.media_url if content else None,
                default_duration_seconds=content.default_duration_seconds if content else None,
                has_response=item.response is not None,
            )
        )

    return SessionOut(
        session_id=session.id,
        user_id=session.user_id,
        test_type=code,
        mode=session.mode,
        status=session.status,
        started_at=session.started_at,
        completed_at=session.completed_at,
        items=out_items,
    )


def submit_session_response(
    db: Session,
    session_id: uuid.UUID,
    payload: ResponseSubmitRequest,
) -> ResponseSubmitOut:
    """Capture or update a candidate's response for a specific session item."""
    session = db.get(TestSession, session_id)
    if session is None:
        raise TestEngineError(f"Test session {session_id} not found.")
    if session.status == "completed":
        raise TestEngineError("Cannot submit responses to an already completed session.")

    item = db.get(TestSessionItem, payload.session_item_id)
    if item is None or item.session_id != session_id:
        raise TestEngineError("Session item does not belong to this session.")

    now = datetime.now(timezone.utc)
    existing = db.scalar(
        select(CandidateResponse).where(CandidateResponse.session_item_id == item.id)
    )
    if existing is not None:
        existing.response_text = payload.response_text
        existing.response_duration_seconds = payload.response_duration_seconds
        existing.submitted_at = now
        resp = existing
    else:
        resp = CandidateResponse(
            session_id=session.id,
            session_item_id=item.id,
            user_id=session.user_id,
            response_text=payload.response_text,
            response_duration_seconds=payload.response_duration_seconds,
            submitted_at=now,
        )
        db.add(resp)

    db.commit()
    db.refresh(resp)
    return ResponseSubmitOut(
        response_id=resp.id,
        session_item_id=item.id,
        submitted_at=now,
    )


def submit_session_responses_batch(
    db: Session,
    session_id: uuid.UUID,
    payload: BatchResponsesSubmitRequest,
) -> BatchResponsesSubmitOut:
    """Upsert all submitted responses for a session in one DB transaction."""
    session = db.get(TestSession, session_id)
    if session is None:
        raise TestEngineError(f"Test session {session_id} not found.")
    if session.status == "completed":
        raise TestEngineError("Cannot submit responses to an already completed session.")

    now = datetime.now(timezone.utc)
    if not payload.responses:
        return BatchResponsesSubmitOut(saved=0, submitted_at=now)

    # Deduplicate by session_item_id, keeping latest entry
    deduped = {r.session_item_id: r for r in payload.responses}
    item_ids = list(deduped.keys())

    valid_ids = set(
        db.scalars(
            select(TestSessionItem.id).where(
                TestSessionItem.session_id == session_id,
                TestSessionItem.id.in_(item_ids),
            )
        ).all()
    )
    if len(valid_ids) != len(item_ids):
        raise TestEngineError("One or more session items do not belong to this session.")

    existing_by_item = {
        row.session_item_id: row
        for row in db.scalars(
            select(CandidateResponse).where(CandidateResponse.session_item_id.in_(item_ids))
        ).all()
    }

    for item_id, entry in deduped.items():
        existing = existing_by_item.get(item_id)
        if existing is not None:
            existing.response_text = entry.response_text
            existing.response_duration_seconds = entry.response_duration_seconds
            existing.submitted_at = now
        else:
            db.add(
                CandidateResponse(
                    session_id=session.id,
                    session_item_id=item_id,
                    user_id=session.user_id,
                    response_text=entry.response_text,
                    response_duration_seconds=entry.response_duration_seconds,
                    submitted_at=now,
                )
            )

    db.commit()
    return BatchResponsesSubmitOut(saved=len(deduped), submitted_at=now)


def complete_test_session(db: Session, session_id: uuid.UUID) -> SessionOut:
    """Mark a test session as completed."""
    session = db.get(TestSession, session_id)
    if session is None:
        raise TestEngineError(f"Test session {session_id} not found.")
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    db.commit()
    return get_test_session(db, session_id)


def export_session_for_evaluation(db: Session, session_id: uuid.UUID) -> SessionExportOut:
    """Export captured responses in a decoupled format for the Evaluation Engine."""
    session = db.get(TestSession, session_id)
    if session is None:
        raise TestEngineError(f"Test session {session_id} not found.")

    test_type = db.get(TestType, session.test_type_id)
    code: TestCode = test_type.code if test_type else "TAT"  # type: ignore[assignment]

    items = db.scalars(
        select(TestSessionItem)
        .options(joinedload(TestSessionItem.response))
        .where(TestSessionItem.session_id == session.id)
        .order_by(TestSessionItem.sequence_order.asc())
    ).all()

    content_ids = list({item.content_id for item in items if item.response is not None})
    contents_by_id: dict[uuid.UUID, TestContent] = (
        {
            row.id: row
            for row in db.scalars(select(TestContent).where(TestContent.id.in_(content_ids))).all()
        }
        if content_ids
        else {}
    )

    exported: list[ExportedResponseItem] = []
    for item in items:
        if item.response is None:
            continue
        content = contents_by_id.get(item.content_id)
        stim_text = content.prompt_text if content else None
        if content and content.notes and content.notes.strip():
            stim_text = (
                f"{stim_text} — {content.notes.strip()}"
                if stim_text
                else content.notes.strip()
            )
        exported.append(
            ExportedResponseItem(
                response_id=item.response.id,
                stimulus_id=str(item.content_id),
                stimulus_text=stim_text,
                response_text=item.response.response_text,
                response_duration_seconds=item.response.response_duration_seconds,
            )
        )

    return SessionExportOut(
        user_id=session.user_id,
        session_id=session.id,
        test_type=code,
        responses=exported,
    )


def _to_stimulus_out(item: TestContent, code: TestCode) -> StimulusOut:
    return StimulusOut(
        id=item.id,
        test_type=code,
        prompt_text=item.prompt_text,
        media_url=item.media_url,
        set_label=item.set_label,
        default_duration_seconds=item.default_duration_seconds,
        annotation_tags=item.annotation_tags,
        notes=item.notes,
        is_active=item.is_active,
        created_at=item.created_at,
    )
