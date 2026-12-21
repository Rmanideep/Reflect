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
    TAT_GENDER_FOCUS,
    ensure_default_test_types,
    write_tat_catalog,
)

BACKEND_ROOT = Path(__file__).resolve().parents[1]
STIMULI_ROOT = BACKEND_ROOT / "data" / "stimuli"
ANNOTATED_ROOT = BACKEND_ROOT / "data" / "annotated"

TAT_CATEGORIES = ("normal", "moderate", "negative", "hazy")
WAT_CATEGORIES = ("positive", "neutral", "negative")
TAT_STANDARD_SIZE = (1200, 900)
# dHash distance at or below which two images count as the same picture
# (re-encodes, resizes, small tone shifts).
TAT_NEAR_DUPLICATE_DISTANCE = 6

TatTag = str | tuple[str, str]


def _edge_colour(fitted, side: str) -> tuple[int, int, int]:
    """Paper tone of one outer edge: 80th percentile of the outermost 2% band.

    A high percentile ignores pencil strokes and thin frame lines that touch the edge.
    """
    import numpy as np

    arr = np.asarray(fitted)
    h, w = arr.shape[:2]
    band = max(2, min(w, h) // 50)
    strip = {
        "top": arr[:band],
        "bottom": arr[h - band :],
        "left": arr[:, :band],
        "right": arr[:, w - band :],
    }[side]
    return tuple(int(v) for v in np.percentile(strip.reshape(-1, 3), 80, axis=0))  # type: ignore[return-value]


def _fit_with_edge_padding(rgb, target_size: tuple[int, int]):
    """Scale rgb to fit target_size and fill each padded side with the tone of the edge it extends."""
    from PIL import Image

    tw, th = target_size
    w, h = rgb.size
    scale = min(tw / w, th / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    fitted = rgb.resize((nw, nh), Image.Resampling.LANCZOS)
    x, y = (tw - nw) // 2, (th - nh) // 2

    canvas = Image.new("RGB", target_size)
    if y > 0:
        canvas.paste(_edge_colour(fitted, "top"), (0, 0, tw, y))
        canvas.paste(_edge_colour(fitted, "bottom"), (0, y + nh, tw, th))
    if x > 0:
        canvas.paste(_edge_colour(fitted, "left"), (0, 0, x, th))
        canvas.paste(_edge_colour(fitted, "right"), (x + nw, 0, tw, th))
    canvas.paste(fitted, (x, y))
    return canvas


def _trim_flat_border(rgb, any_tone: bool = False):
    """Crop textureless bands (letterboxing, scan margins, old padding) from each side.

    By default only near-white or near-black bands are removed, so soft vignettes and
    tinted paper stay. any_tone=True also strips flat bands of any colour.
    """
    import numpy as np

    grey = np.asarray(rgb.convert("L"), dtype=np.float32)
    h, w = grey.shape

    def flat(line: "np.ndarray") -> bool:
        if line.std() >= 4:
            return False
        mean = line.mean()
        return any_tone or mean > 236 or mean < 40

    top, bottom, left, right = 0, h, 0, w
    while top < bottom - 1 and flat(grey[top, left:right]):
        top += 1
    while bottom - 1 > top and flat(grey[bottom - 1, left:right]):
        bottom -= 1
    while left < right - 1 and flat(grey[top:bottom, left]):
        left += 1
    while right - 1 > left and flat(grey[top:bottom, right - 1]):
        right -= 1

    if (right - left) < w * 0.4 or (bottom - top) < h * 0.4:
        return rgb
    if (left, top, right, bottom) == (0, 0, w, h):
        return rgb
    return rgb.crop((left, top, right, bottom))


def _render_tat_image(src: Path, target_size: tuple[int, int] = TAT_STANDARD_SIZE):
    """Return src trimmed of flat bars and fitted into target_size (no distortion), or None if unreadable."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return None

    try:
        with Image.open(src) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA", "P"):
                rgba = img.convert("RGBA")
                flat = Image.new("RGB", rgba.size, (255, 255, 255))
                flat.paste(rgba, mask=rgba.split()[-1])
                rgb = flat
            else:
                rgb = img.convert("RGB")
            rgb = _trim_flat_border(rgb)
            if rgb.size == target_size:
                return rgb.copy()
            return _fit_with_edge_padding(rgb, target_size)
    except Exception:
        return None


def _image_dhash(path: Path) -> int | None:
    """64-bit difference hash of the picture without its padding; None if unreadable."""
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(path) as img:
            content = _trim_flat_border(img.convert("RGB"), any_tone=True)
            small = content.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    except Exception:
        return None
    px = list(small.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (px[row * 9 + col] > px[row * 9 + col + 1])
    return bits


def _is_near_duplicate(h: int | None, known: list[int]) -> bool:
    return h is not None and any(bin(h ^ k).count("1") <= TAT_NEAR_DUPLICATE_DISTANCE for k in known)


def _resolve_tat_tag(tag: TatTag) -> tuple[str, str]:
    """Accept "category" or (category, gender_focus) and validate both."""
    category, gender_focus = (tag, "neutral") if isinstance(tag, str) else tag
    category = category.strip().lower()
    gender_focus = gender_focus.strip().lower()
    if category not in TAT_CATEGORIES:
        raise ValueError(f"Invalid TAT category '{category}'. Allowed: {TAT_CATEGORIES}")
    if gender_focus not in TAT_GENDER_FOCUS:
        raise ValueError(f"Invalid TAT gender_focus '{gender_focus}'. Allowed: {TAT_GENDER_FOCUS}")
    return category, gender_focus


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
    """Classify a batch of WAT words into positive, neutral, or negative using the configured AI provider."""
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
    tag_resolver: Callable[[Path], TatTag] | None = None,
) -> int:
    """Detect new TAT images in tat_dir, tag them, rename serially, and move to annotated/tat/.

    Exact and near-duplicate images (against annotated/tat/ and within the batch) are
    discarded. Readable images are fitted to 1200x900 and saved as JPEG.
    """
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

    annotated_files = [
        p for p in annotated_tat_dir.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    ]
    existing_hashes = {_file_sha256(p) for p in annotated_files}
    existing_dhashes = [h for h in (_image_dhash(p) for p in annotated_files) if h is not None]

    image_files = sorted(
        p for p in tat_dir.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    )

    next_serial = _next_tat_serial(annotated_tat_dir)
    added = 0
    for img_path in image_files:
        img_hash = _file_sha256(img_path)
        img_dhash = _image_dhash(img_path)
        if img_hash in existing_hashes or _is_near_duplicate(img_dhash, existing_dhashes):
            img_path.unlink()
            continue

        if preview:
            subprocess.run(["open", str(img_path)], check=False)

        if tag_resolver is not None:
            category, gender_focus = _resolve_tat_tag(tag_resolver(img_path))
        else:
            category = prompt_choice(f"TAT Image: {img_path.name}", TAT_CATEGORIES)
            gender_focus = prompt_choice("Who is the central figure?", TAT_GENDER_FOCUS)

        rendered = _render_tat_image(img_path)
        ext = ".jpg" if rendered is not None else img_path.suffix.lower()
        new_filename = f"tat_{next_serial:03d}{ext}"
        while (annotated_tat_dir / new_filename).exists():
            next_serial += 1
            new_filename = f"tat_{next_serial:03d}{ext}"
        dest_path = annotated_tat_dir / new_filename

        if rendered is not None:
            rendered.save(dest_path, format="JPEG", quality=88, optimize=True, progressive=True)
            img_path.unlink()
        else:
            shutil.move(str(img_path), str(dest_path))
        existing_hashes.add(img_hash)
        if img_dhash is not None:
            existing_dhashes.append(img_dhash)
        media_url = f"/media/tat/{new_filename}"

        if media_url not in existing_urls:
            db.add(
                TestContent(
                    test_type_id=tat_type.id,
                    media_url=media_url,
                    set_label=set_label,
                    default_duration_seconds=240,
                    annotation_tags={"category": category, "gender_focus": gender_focus},
                    is_active=True,
                )
            )
            existing_urls.add(media_url)
            added += 1

        next_serial += 1

    if added:
        db.commit()
        export_tat_catalog(db, annotated_tat_dir)
    return added


def export_tat_catalog(db: Session, annotated_tat_dir: Path = ANNOTATED_ROOT / "tat") -> None:
    """Write annotated_tat.csv from the database, keeping only rows whose image file exists."""
    tat_type = ensure_default_test_types(db)["TAT"]
    rows: list[dict[str, str]] = []
    for item in db.scalars(
        select(TestContent).where(
            TestContent.test_type_id == tat_type.id,
            TestContent.media_url.is_not(None),
        )
    ).all():
        fname = Path(item.media_url).name
        if not (annotated_tat_dir / fname).is_file():
            continue
        tags = item.annotation_tags if isinstance(item.annotation_tags, dict) else {}
        rows.append(
            {
                "filename": fname,
                "media_url": item.media_url,
                "category": str(tags.get("category", "")),
                "gender_focus": str(tags.get("gender_focus", "neutral")),
                "active": "true" if item.is_active else "false",
            }
        )
    write_tat_catalog(rows, annotated_tat_dir / "annotated_tat.csv")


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
            writer.writerow(["word", "category", "set_label"])
            for row in all_wat:
                cat = (row.annotation_tags or {}).get("category", "neutral")
                writer.writerow([row.prompt_text or "", cat, row.set_label or ""])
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
            writer.writerow(["situation", "category", "set_label"])
            for row in all_srt:
                cat = (row.annotation_tags or {}).get("category", "")
                writer.writerow([row.prompt_text or "", cat, row.set_label or ""])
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
    parser.add_argument("--use-ai", action="store_true", help="Auto-tag WAT words using the configured AI model")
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
