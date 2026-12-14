"""CLI script to ingest and annotate stimuli from backend/data/stimuli/{tat,wat,srt}/.

Usage:
    cd backend
    .venv/bin/python -m scripts.annotate_stimuli
    .venv/bin/python -m scripts.annotate_stimuli --use-ai
    .venv/bin/python -m scripts.annotate_stimuli --preview
"""

import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from typing import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProvider, LLMProviderError
from app.ai.providers.registry import get_llm_provider
from app.database.connection import SessionLocal
from app.database.models.test_engine import TestContent
from app.test_engine.service import (
    ALLOWED_IMAGE_EXTENSIONS,
    ensure_default_test_types,
)

BACKEND_ROOT = Path(__file__).resolve().parents[1]
STIMULI_ROOT = BACKEND_ROOT / "data" / "stimuli"
ANNOTATED_ROOT = BACKEND_ROOT / "data" / "annotated"

TAT_CATEGORIES = ("normal", "moderate", "negative", "hazy")
WAT_CATEGORIES = ("positive", "neutral", "negative")
TAT_STANDARD_SIZE = (1200, 900)


def _normalize_tat_image_size(
    image_path: Path,
    target_size: tuple[int, int] = TAT_STANDARD_SIZE,
) -> bool:
    """Resize/pad a TAT image to uniform dimensions without cropping or distortion."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return False

    try:
        with Image.open(image_path) as img:
            if img.size == target_size:
                return False
            rgb = img.convert("RGB")
            normalized = ImageOps.pad(
                rgb,
                target_size,
                method=Image.Resampling.LANCZOS,
                color=(255, 255, 255),
            )
            fmt = "PNG" if image_path.suffix.lower() == ".png" else "JPEG"
            save_kwargs = {"quality": 95} if fmt == "JPEG" else {}
            normalized.save(image_path, format=fmt, **save_kwargs)
            return True
    except Exception:
        # Ignore non-image mock bytes in unit tests
        return False


def _normalize_text(text: str) -> str:
    """Normalize stimulus text for case- and whitespace-insensitive deduplication."""
    return " ".join(text.split()).lower()


def _file_sha256(path: Path) -> str:
    """Compute the SHA-256 hex digest of a file."""
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_text_folder(folder: Path, valid_tags: tuple[str, ...] | None = None) -> list[tuple[str, str | None]]:
    """Read .txt or .csv stimulus files in a folder into (text, optional_tag) pairs."""
    if not folder.is_dir():
        return []

    items: list[tuple[str, str | None]] = []
    for file_path in sorted(folder.iterdir()):
        if not file_path.is_file() or file_path.name.startswith("."):
            continue
        suffix = file_path.suffix.lower()
        if suffix == ".txt":
            for raw in file_path.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if line and not line.startswith("#"):
                    items.append((line, None))
        elif suffix == ".csv":
            with file_path.open(encoding="utf-8", newline="") as fh:
                reader = csv.reader(fh)
                for row in reader:
                    if not row:
                        continue
                    text = row[0].strip()
                    if not text or text.lower() in {"word", "situation", "prompt"}:
                        continue
                    tag = row[1].strip().lower() if len(row) > 1 and row[1].strip() else None
                    if valid_tags and tag not in valid_tags:
                        tag = None
                    items.append((text, tag))
    return items


def classify_wat_batch_with_ai(words: list[str], provider: LLMProvider) -> dict[str, str]:
    """Classify a batch of WAT words into positive, neutral, or negative using Ollama."""
    system_prompt = (
        "Classify each Word Association Test (WAT) word into exactly one category: "
        '"positive", "neutral", or "negative". '
        'Respond ONLY with JSON mapping each word to its category, e.g. '
        '{"COURAGE": "positive", "TABLE": "neutral", "FEAR": "negative"}.'
    )
    user_prompt = "Words:\n" + "\n".join(words)
    resp = provider.generate_json(system_prompt, user_prompt)
    raw_map = json.loads(resp.content)
    if not isinstance(raw_map, dict):
        raise ValueError("AI batch response must be a JSON object")

    normalized: dict[str, str] = {}
    for k, v in raw_map.items():
        cat = str(v).strip().lower()
        if cat in WAT_CATEGORIES:
            normalized[str(k).strip().lower()] = cat
    return normalized


def prompt_choice(label: str, options: tuple[str, ...]) -> str:
    """Interactive CLI selector returning one of the allowed options."""
    menu = "  ".join(f"[{idx}] {opt}" for idx, opt in enumerate(options, start=1))
    while True:
        raw = input(f"  {label}\n  {menu}\n  Choose (1-{len(options)}): ").strip()
        if raw.isdigit():
            pos = int(raw) - 1
            if 0 <= pos < len(options):
                return options[pos]
        if raw.lower() in options:
            return raw.lower()
        print("  Invalid choice, please try again.")


def _next_tat_serial(annotated_dir: Path) -> int:
    """Determine the next 1-based serial number in annotated/tat/."""
    highest = 0
    for p in annotated_dir.iterdir():
        if not p.is_file():
            continue
        match = re.match(r"^tat_(\d+)$", p.stem)
        if match:
            highest = max(highest, int(match.group(1)))
    return highest + 1


def sync_tat_stimuli(
    db: Session,
    tat_dir: Path = STIMULI_ROOT / "tat",
    annotated_tat_dir: Path = ANNOTATED_ROOT / "tat",
    set_label: str = "set-01",
    preview: bool = False,
    tag_resolver: Callable[[Path], str] | None = None,
) -> int:
    """Detect new TAT images in tat_dir, tag them, rename serially, and move to annotated/tat/."""
    tat_dir.mkdir(parents=True, exist_ok=True)
    annotated_tat_dir.mkdir(parents=True, exist_ok=True)
    types_map = ensure_default_test_types(db)
    tat_type = types_map["TAT"]

    existing_urls = set(
        db.scalars(
            select(TestContent.media_url).where(
                TestContent.test_type_id == tat_type.id,
                TestContent.media_url.is_not(None),
            )
        ).all()
    )

    existing_hashes = {
        _file_sha256(p)
        for p in annotated_tat_dir.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    }

    image_files = sorted(
        p for p in tat_dir.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    )

    next_serial = _next_tat_serial(annotated_tat_dir)
    added = 0
    for img_path in image_files:
        img_hash = _file_sha256(img_path)
        if img_hash in existing_hashes:
            img_path.unlink()
            continue

        if preview:
            subprocess.run(["open", str(img_path)], check=False)

        if tag_resolver is not None:
            category = tag_resolver(img_path)
        else:
            category = prompt_choice(f"TAT Image: {img_path.name}", TAT_CATEGORIES)

        if category not in TAT_CATEGORIES:
            raise ValueError(f"Invalid TAT category '{category}'. Allowed: {TAT_CATEGORIES}")

        ext = img_path.suffix.lower()
        new_filename = f"tat_{next_serial:03d}{ext}"
        dest_path = annotated_tat_dir / new_filename
        while dest_path.exists():
            next_serial += 1
            new_filename = f"tat_{next_serial:03d}{ext}"
            dest_path = annotated_tat_dir / new_filename

        shutil.move(str(img_path), str(dest_path))
        _normalize_tat_image_size(dest_path)
        existing_hashes.add(img_hash)
        media_url = f"/media/tat/{new_filename}"

        if media_url not in existing_urls:
            db.add(
                TestContent(
                    test_type_id=tat_type.id,
                    media_url=media_url,
                    set_label=set_label,
                    default_duration_seconds=240,
                    annotation_tags={"category": category},
                    is_active=True,
                )
            )
            existing_urls.add(media_url)
            added += 1

        next_serial += 1

    if added:
        db.commit()
        out_csv = annotated_tat_dir / "annotated_tat.csv"
        all_tat = db.scalars(
            select(TestContent)
            .where(TestContent.test_type_id == tat_type.id)
            .order_by(TestContent.media_url.asc())
        ).all()
        with out_csv.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(["filename", "media_url", "category"])
            for row in all_tat:
                if not row.media_url:
                    continue
                fname = Path(row.media_url).name
                if not (annotated_tat_dir / fname).is_file():
                    continue
                cat = (row.annotation_tags or {}).get("category", "")
                writer.writerow([fname, row.media_url, cat])
    return added


def sync_wat_stimuli(
    db: Session,
    wat_dir: Path = STIMULI_ROOT / "wat",
    annotated_wat_dir: Path = ANNOTATED_ROOT / "wat",
    set_label: str = "set-01",
    use_ai: bool = False,
    provider: LLMProvider | None = None,
    tag_resolver: Callable[[str], str] | None = None,
) -> int:
    """Ingest and tag new WAT words from wat_dir."""
    wat_dir.mkdir(parents=True, exist_ok=True)
    types_map = ensure_default_test_types(db)
    wat_type = types_map["WAT"]

    existing_words = {
        _normalize_text(w)
        for w in db.scalars(
            select(TestContent.prompt_text).where(
                TestContent.test_type_id == wat_type.id,
                TestContent.prompt_text.is_not(None),
            )
        ).all()
    }

    parsed = parse_text_folder(wat_dir, valid_tags=WAT_CATEGORIES)
    active_provider = (provider or get_llm_provider()) if use_ai else None

    seen_pending: set[str] = set()
    pending: list[tuple[str, str | None]] = []
    for w, t in parsed:
        norm = _normalize_text(w)
        if norm and norm not in existing_words and norm not in seen_pending:
            seen_pending.add(norm)
            pending.append((w.strip(), t))
    if not pending:
        return 0

    ai_map: dict[str, str] = {}
    if active_provider is not None:
        need_ai = [w for w, t in pending if t not in WAT_CATEGORIES]
        for start in range(0, len(need_ai), 25):
            chunk = need_ai[start : start + 25]
            ai_map.update(classify_wat_batch_with_ai(chunk, active_provider))

    added = 0
    for word, pre_tag in pending:
        norm = _normalize_text(word)
        if not norm or norm in existing_words:
            continue
        if pre_tag in WAT_CATEGORIES:
            category = pre_tag
        elif tag_resolver is not None:
            category = tag_resolver(word)
        elif word.lower() in ai_map:
            category = ai_map[word.lower()]
        elif active_provider is not None:
            category = "neutral"
        else:
            category = prompt_choice(f"WAT Word: {word}", WAT_CATEGORIES)

        if category not in WAT_CATEGORIES:
            raise ValueError(f"Invalid WAT category '{category}'. Allowed: {WAT_CATEGORIES}")

        db.add(
            TestContent(
                test_type_id=wat_type.id,
                prompt_text=word,
                set_label=set_label,
                default_duration_seconds=15,
                annotation_tags={"category": category},
                is_active=True,
            )
        )
        existing_words.add(norm)
        added += 1

    if added:
        db.commit()
        annotated_wat_dir.mkdir(parents=True, exist_ok=True)
        out_csv = annotated_wat_dir / "annotated_wat.csv"
        all_wat = db.scalars(
            select(TestContent)
            .where(TestContent.test_type_id == wat_type.id)
            .order_by(TestContent.created_at.asc())
        ).all()
        with out_csv.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(["word", "category"])
            for row in all_wat:
                cat = (row.annotation_tags or {}).get("category", "neutral")
                writer.writerow([row.prompt_text or "", cat])
    return added


def sync_srt_stimuli(
    db: Session,
    srt_dir: Path = STIMULI_ROOT / "srt",
    annotated_srt_dir: Path = ANNOTATED_ROOT / "srt",
    set_label: str = "set-01",
) -> int:
    """Ingest new SRT situations from srt_dir."""
    srt_dir.mkdir(parents=True, exist_ok=True)
    types_map = ensure_default_test_types(db)
    srt_type = types_map["SRT"]

    existing_situations = {
        _normalize_text(s)
        for s in db.scalars(
            select(TestContent.prompt_text).where(
                TestContent.test_type_id == srt_type.id,
                TestContent.prompt_text.is_not(None),
            )
        ).all()
    }

    parsed = parse_text_folder(srt_dir)
    added = 0
    for situation, tag in parsed:
        norm = _normalize_text(situation)
        if not norm or norm in existing_situations:
            continue

        db.add(
            TestContent(
                test_type_id=srt_type.id,
                prompt_text=situation.strip(),
                set_label=set_label,
                default_duration_seconds=30,
                annotation_tags={"category": tag} if tag else None,
                is_active=True,
            )
        )
        existing_situations.add(norm)
        added += 1

    if added:
        db.commit()
        annotated_srt_dir.mkdir(parents=True, exist_ok=True)
        out_csv = annotated_srt_dir / "annotated_srt.csv"
        all_srt = db.scalars(
            select(TestContent)
            .where(TestContent.test_type_id == srt_type.id)
            .order_by(TestContent.created_at.asc())
        ).all()
        with out_csv.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(["situation", "category"])
            for row in all_srt:
                cat = (row.annotation_tags or {}).get("category", "")
                writer.writerow([row.prompt_text or "", cat])
    return added


def sync_sdt_stimuli(
    db: Session,
    sdt_dir: Path = STIMULI_ROOT / "sdt",
    annotated_sdt_dir: Path = ANNOTATED_ROOT / "sdt",
    set_label: str = "set-01",
) -> int:
    """Ingest new SDT questions from sdt_dir and export annotated_sdt.csv."""
    sdt_dir.mkdir(parents=True, exist_ok=True)
    types_map = ensure_default_test_types(db)
    sdt_type = types_map["SDT"]

    existing_questions = {
        _normalize_text(q)
        for q in db.scalars(
            select(TestContent.prompt_text).where(
                TestContent.test_type_id == sdt_type.id,
                TestContent.prompt_text.is_not(None),
            )
        ).all()
    }

    parsed = parse_text_folder(sdt_dir)
    added = 0
    for question, tag in parsed:
        norm = _normalize_text(question)
        if not norm or norm in existing_questions:
            continue

        db.add(
            TestContent(
                test_type_id=sdt_type.id,
                prompt_text=question.strip(),
                set_label=set_label,
                default_duration_seconds=180,
                annotation_tags={"category": tag} if tag else None,
                is_active=True,
            )
        )
        existing_questions.add(norm)
        added += 1

    if added:
        db.commit()
        annotated_sdt_dir.mkdir(parents=True, exist_ok=True)
        out_csv = annotated_sdt_dir / "annotated_sdt.csv"
        all_sdt = db.scalars(
            select(TestContent)
            .where(TestContent.test_type_id == sdt_type.id)
            .order_by(TestContent.created_at.asc())
        ).all()
        with out_csv.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(["question", "category"])
            for row in all_sdt:
                cat = (row.annotation_tags or {}).get("category", "")
                writer.writerow([row.prompt_text or "", cat])
    return added


def main() -> None:
    parser = argparse.ArgumentParser(description="Annotate & sync TAT, WAT, SRT, and SDT stimuli.")
    parser.add_argument("--set-label", default="set-01", help="Set label for imported items")
    parser.add_argument("--use-ai", action="store_true", help="Auto-tag WAT words using Ollama")
    parser.add_argument("--preview", action="store_true", help="Open TAT images in Preview while tagging")
    args = parser.parse_args()

    with SessionLocal() as db:
        try:
            tat_added = sync_tat_stimuli(db, set_label=args.set_label, preview=args.preview)
            wat_added = sync_wat_stimuli(db, set_label=args.set_label, use_ai=args.use_ai)
            srt_added = sync_srt_stimuli(db, set_label=args.set_label)
            sdt_added = sync_sdt_stimuli(db, set_label=args.set_label)
            print(
                f"Sync complete — Added TAT: {tat_added}, WAT: {wat_added}, SRT: {srt_added}, SDT: {sdt_added}"
            )
        except LLMProviderError as exc:
            print(f"AI tagging error: {exc}")
            raise SystemExit(1) from exc


if __name__ == "__main__":
    main()
