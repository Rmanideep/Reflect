import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import urllib.error

from app.ai.json_util import parse_json_object
from app.ai.output_schemas import BOOKLET_PAGE_SCHEMA, PIQ_FIELDS_SCHEMA
from app.ai.providers.base import LLMProviderError
from app.ai.providers.registry import get_ocr_provider
from app.core.config import get_settings


class OCREngineError(RuntimeError):
    """Raised when no OCR backend is able to extract text from an uploaded sheet."""


def _vision_engine_label() -> str:
    return f"{get_settings().ocr.provider}_vision"


def _call_vision_model(
    system_prompt: str,
    user_text: str,
    images_b64: list[str],
    json_mode: bool = False,
    json_schema: dict | None = None,
) -> str:
    """Send page images to the OCR model configured by OCR_* (or AI_*) and return its text."""
    try:
        reply = get_ocr_provider().generate_vision(
            system_prompt,
            user_text,
            images_b64,
            json_mode=json_mode or json_schema is not None,
            json_schema=json_schema,
        )
    except LLMProviderError as exc:
        raise OCREngineError(str(exc)) from exc
    text = reply.content.strip()
    if not text:
        raise OCREngineError("Vision OCR returned empty text.")
    return text


def _preprocess_for_handwriting(image_bytes: bytes) -> bytes:
    """Enhance contrast and stroke sharpness on scanned/photographed handwritten pages."""
    try:
        import cv2
        import numpy as np

        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return image_bytes

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        gray = _deskew_gray(gray)
        # Keep enough resolution for small WAT/SRT handwriting without sending huge phone photos.
        h, w = gray.shape
        max_dim = 1800
        if max(h, w) > max_dim:
            scale = max_dim / float(max(h, w))
            gray = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        # Normalize uneven lighting/shadows with CLAHE
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        # Gentle sharpening to make pen strokes crisp
        blurred = cv2.GaussianBlur(enhanced, (0, 0), sigmaX=1.2)
        sharpened = cv2.addWeighted(enhanced, 1.4, blurred, -0.4, 0)
        ok, encoded = cv2.imencode(".jpg", sharpened, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
        return encoded.tobytes() if ok else image_bytes
    except Exception:
        return image_bytes


def _deskew_gray(gray):
    """Rotate a near-horizontal page so handwritten lines sit straighter for OCR."""
    try:
        import cv2
        import numpy as np

        inverted = cv2.bitwise_not(gray)
        thresh = cv2.threshold(inverted, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)[1]
        coords = np.column_stack(np.where(thresh > 0))
        if coords.size == 0:
            return gray
        angle = cv2.minAreaRect(coords)[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle
        if abs(angle) < 0.4 or abs(angle) > 12:
            return gray
        h, w = gray.shape
        matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
        return cv2.warpAffine(
            gray,
            matrix,
            (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )
    except Exception:
        return gray


def _extract_with_vision_model(image_bytes: bytes, test_type: str | None = None) -> str:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    test_hint = f" for the SSB {test_type} test" if test_type else " for an SSB psychology test"
    system_prompt = (
        "You are an accurate OCR transcription engine. Transcribe EVERY handwritten or printed "
        "paragraph, sentence, and word from the image verbatim. "
        "Numbering is the boundary between answers: keep each numbered item separate, using the "
        "exact number written on the page (01, 1., 1), Q1). Never merge two numbered answers. "
        "If a number is written with no answer beside it, keep that number blank. Never fill a blank number from the next answer. "
        "Preserve blank lines and paragraph gaps inside an answer, especially TAT stories and SDT paragraphs. "
        "NEVER skip, summarize, or omit any numbered answer, paragraph, sentence, or word. "
        "Keep the candidate's own spelling and wording. Do not rewrite, summarise, or 'correct' the answer. "
        "Add a missing full stop only when a sentence clearly ends without one."
    )
    return _call_vision_model(
        system_prompt=system_prompt,
        user_text=f"Transcribe all written text{test_hint} from this answer sheet image:",
        images_b64=[b64],
        json_mode=False,
    )


def _extract_with_tesseract(image_bytes: bytes, suffix: str = ".png") -> str:
    tesseract_bin = shutil.which("tesseract") or (
        "/opt/homebrew/bin/tesseract" if Path("/opt/homebrew/bin/tesseract").exists() else None
    )
    if not tesseract_bin:
        raise OCREngineError("Tesseract binary is not installed.")

    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(image_bytes)
        tmp.flush()
        proc = subprocess.run(
            [tesseract_bin, tmp.name, "stdout", "--psm", "6"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
    if proc.returncode != 0:
        raise OCREngineError(f"Tesseract failed: {proc.stderr.strip()}")
    return proc.stdout.strip()


_PAGE_MARKER = re.compile(r"^---\s*page\s+\d+\s*---$", re.I)
_PUNCTUATED_ITEM = re.compile(
    r"^\s*(?:(?:q(?:uestion)?|srt|tat|wat|sdt|story|item|ans(?:wer)?|no)\s*[.:)\-]?\s*)?"
    r"(?:\()?0*(\d{1,2})(?:\))?\s*(?:[.):,\-]|[.:])\s*(.*)$",
    re.I,
)
_NUMBER_ONLY_ITEM = re.compile(r"^\s*(?:\()?0*(\d{1,2})(?:\))?\s*[.):,\-]?\s*$")
_SPACED_ITEM = re.compile(r"^\s*(0\d{1,2}|\d{1,2})\s+([A-Z\"'].*)$")
_SDT_HEADINGS = (
    "parents' opinion",
    "parents opinion",
    "teachers' / employer's opinion",
    "teachers / employers opinion",
    "teacher's / employer's opinion",
    "friends' opinion",
    "friends / colleagues opinion",
    "friends' / colleagues' opinion",
    "self-opinion",
    "self opinion",
    "qualities to develop",
)
_NOISE_ITEM_TEXT = re.compile(r"^[\d\s.):,\-]+$")


def _join_item_buffer(buffer: list[str]) -> str:
    """Join wrapped lines, keeping blank-line paragraph gaps inside one numbered answer."""
    paragraphs: list[str] = []
    current: list[str] = []
    for line in buffer:
        if not line.strip():
            if current:
                paragraphs.append(" ".join(current).strip())
                current = []
            continue
        current.append(line.strip())
    if current:
        paragraphs.append(" ".join(current).strip())
    return "\n\n".join(part for part in paragraphs if part)


def _normalize_ocr_item_text(text: str) -> str:
    cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    lowered = cleaned.lower()
    for heading in _SDT_HEADINGS:
        if lowered.startswith(heading):
            cleaned = cleaned[len(heading) :].lstrip(" :-.\n")
            break
    if _NOISE_ITEM_TEXT.match(cleaned):
        return ""
    return cleaned


def _match_numbered_item_line(
    line: str,
    current_num: str | None,
    current_text: str,
) -> tuple[str, str] | None:
    """Return (item_number, rest) when a line starts a new numbered answer."""
    stripped = line.strip()
    if not stripped or _PAGE_MARKER.match(stripped):
        return None

    punctuated = _PUNCTUATED_ITEM.match(line)
    number_only = _NUMBER_ONLY_ITEM.match(line)
    match = punctuated or number_only
    padded = False
    rest = ""
    if match:
        number = str(int(match.group(1)))
        rest = match.group(2).strip() if punctuated else ""
        padded = bool(re.match(r"^\s*(?:\()?0\d", line))
        punctuated_hit = True
    else:
        spaced = _SPACED_ITEM.match(line)
        if not spaced:
            return None
        raw_number = spaced.group(1)
        number = str(int(raw_number))
        rest = spaced.group(2).strip()
        padded = raw_number.startswith("0")
        punctuated_hit = False

    item_no = int(number)
    if item_no < 1 or item_no > 60:
        return None
    if punctuated_hit or not rest:
        return number, rest
    # Unpunctuated "32 I will..." is a new WAT/SRT item. A long TAT/SDT paragraph
    # that happens to start with "2 Hours later" must stay inside the current answer.
    if padded:
        return number, rest
    if current_num is None:
        return number, rest
    if item_no == int(current_num) + 1 and len(current_text) <= 80:
        return number, rest
    return None


def _parse_numbered_items_from_text(raw_text: str) -> dict[str, str]:
    """Parse numbered lines/blocks (e.g. '01. ...' or '1) ...') into {number_str: text}."""
    items: dict[str, str] = {}
    current_num: str | None = None
    buffer: list[str] = []

    def flush() -> None:
        if current_num is None:
            return
        items[current_num] = _normalize_ocr_item_text(_join_item_buffer(buffer))

    for line in raw_text.splitlines():
        stripped = line.strip()
        if _PAGE_MARKER.match(stripped):
            continue
        matched = _match_numbered_item_line(line, current_num, _join_item_buffer(buffer))
        if matched:
            flush()
            current_num, rest = matched
            buffer = [rest] if rest else []
            continue
        if current_num is None:
            continue
        if not stripped:
            if buffer and buffer[-1] != "":
                buffer.append("")
            continue
        buffer.append(stripped)

    flush()
    return items


def _ingest_booklet_items(
    raw_items: object,
) -> tuple[dict[str, str], dict[str, dict[str, object]]]:
    """Accept numbered dicts, arrays of {number,text}, or plain numbered lists."""
    parsed_items: dict[str, str] = {}
    item_meta: dict[str, dict[str, object]] = {}
    if isinstance(raw_items, dict):
        for key, value in raw_items.items():
            num_match = re.search(r"\d+", str(key))
            text, meta = _ocr_item_text_and_review(value)
            if num_match:
                item_no = int(num_match.group(0))
                if 1 <= item_no <= 60:
                    item_key = str(item_no)
                    parsed_items[item_key] = text
                    item_meta[item_key] = meta
        return parsed_items, item_meta
    if isinstance(raw_items, list):
        for pos, entry in enumerate(raw_items, start=1):
            text, meta = _ocr_item_text_and_review(entry)
            number = pos
            if isinstance(entry, dict) and entry.get("number") is not None:
                try:
                    number = int(entry.get("number"))
                except (TypeError, ValueError):
                    number = pos
            if 1 <= number <= 60:
                item_key = str(number)
                parsed_items[item_key] = text
                item_meta[item_key] = meta
    return parsed_items, item_meta


def _recover_numbered_booklet_items(items: dict[str, str]) -> dict[str, str]:
    """Split a merged OCR blob back into numbered answers when the page text still has numbers."""
    recovered: dict[str, str] = {}
    for key, text in items.items():
        normalized = _normalize_ocr_item_text(text)
        parsed = _parse_numbered_items_from_text(normalized)
        if parsed:
            recovered.update(
                {
                    parsed_key: _normalize_ocr_item_text(parsed_value)
                    for parsed_key, parsed_value in parsed.items()
                }
            )
            continue
        recovered[key] = normalized
    return recovered


def _detect_section_from_text(raw_text: str, page_index: int) -> str:
    upper = raw_text.upper()
    if "THEMATIC APPERCEPTION" in upper or "TAT" in upper or "BLANK SLIDE" in upper:
        return "TAT"
    if "WORD ASSOCIATION" in upper or "WAT" in upper:
        return "WAT"
    if "SITUATION REACTION" in upper or "SRT" in upper:
        return "SRT"
    if "SELF DESCRIPTION" in upper or "SDT" in upper or "PARENTS' OPINION" in upper:
        return "SDT"
    # Fallback to standard 16-page dossier layout: 1-6 TAT, 7-9 WAT, 10-13 SRT, 14-16 SDT
    if page_index <= 6:
        return "TAT"
    if page_index <= 9:
        return "WAT"
    if page_index <= 13:
        return "SRT"
    return "SDT"


_SECTION_ORDER = ("TAT", "WAT", "SRT", "SDT")
_SECTION_MAX_ITEMS = {"TAT": 12, "WAT": 60, "SRT": 60, "SDT": 5}


def _detect_explicit_section_header(raw_text: str) -> str | None:
    """Return section only if an explicit section title appears on the page."""
    upper = raw_text.upper()
    if "THEMATIC APPERCEPTION" in upper or "PART A" in upper and "TAT" in upper:
        return "TAT"
    if "WORD ASSOCIATION" in upper or "PART B" in upper and "WAT" in upper:
        return "WAT"
    if "SITUATION REACTION" in upper or "PART C" in upper and "SRT" in upper:
        return "SRT"
    if "SELF DESCRIPTION" in upper or "PART D" in upper and "SDT" in upper:
        return "SDT"
    return None


def _ocr_item_text_and_review(value: object) -> tuple[str, dict[str, object]]:
    """Accept either a plain OCR string or a structured {text, confidence, needs_review} item."""
    meta: dict[str, object] = {"confidence": None, "needs_review": False, "review_reason": ""}
    if isinstance(value, dict):
        text = _format_piq_value(value.get("text") if "text" in value else value) or ""
        confidence = value.get("confidence")
        try:
            meta["confidence"] = float(confidence) if confidence is not None else None
        except (TypeError, ValueError):
            meta["confidence"] = None
        reason = str(value.get("review_reason") or "").strip()
        needs_review = bool(value.get("needs_review"))
        if meta["confidence"] is not None and float(meta["confidence"]) < 0.72:
            needs_review = True
            reason = reason or "Low OCR confidence"
        if any(token in text.lower() for token in ("[illegible]", "???", "[?]")):
            needs_review = True
            reason = reason or "Unclear handwriting"
        meta["needs_review"] = needs_review
        meta["review_reason"] = reason
        return _normalize_ocr_item_text(text), meta
    text = _format_piq_value(value) if isinstance(value, (dict, list)) else str(value)
    return _normalize_ocr_item_text(text or ""), meta


def review_reason_for_text(text: str, meta: dict[str, object] | None = None) -> str | None:
    """Return a short reason when a transcribed answer should be checked by the candidate."""
    cleaned = (text or "").strip()
    if not cleaned:
        return None
    if meta and meta.get("needs_review"):
        return str(meta.get("review_reason") or "Check this transcription")
    if any(token in cleaned.lower() for token in ("[illegible]", "???", "[?]")):
        return "Unclear handwriting"
    if len(cleaned.split()) <= 1 and len(cleaned) <= 3:
        return "Very short transcription"
    return None


def _extract_booklet_page_with_vision(
    image_bytes: bytes,
    page_index: int,
    previous_section: str | None = None,
    total_pages: int = 16,
) -> dict[str, object]:
    processed_bytes = _preprocess_for_handwriting(image_bytes)
    b64 = base64.b64encode(processed_bytes).decode("ascii")
    prev_hint = (
        f" The previous page belonged to section {previous_section}. "
        "Booklet sections always appear in order: TAT -> WAT -> SRT -> SDT. "
        "Continuation pages often do NOT have a section title at the top."
        if previous_section
        else " Booklet sections always appear in order: TAT -> WAT -> SRT -> SDT."
    )
    system_prompt = (
        "You are an expert handwriting transcription engine for an SSB Psychology Answer Booklet. "
        "Identify which section is on this page: "
        "TAT = 1-3 long multi-sentence stories per page (numbered 1-12); "
        "WAT = many short single-sentence associations per page (numbered 1-60); "
        "SRT = short action reactions to situations (numbered 1-60); "
        "SDT = 5 self-description paragraphs (Parents, Teachers/Employer, Friends, Self, Qualities to develop)."
        f"{prev_hint} "
        "If there is NO explicit new section header on the page and the content continues the previous section "
        "(for example, 1-2 stories continuing TAT), keep the previous section. "
        "Numbering is the most important extraction rule. Each answer starts with its item number "
        "(01, 1., 1), Q1, Story 1). Use that exact number as the JSON key. "
        "A blank line or visible gap after a numbered answer means the next numbered answer has started. "
        "Never merge two numbered answers into one item, and never split one numbered answer across two keys. "
        "Inside one TAT story or SDT paragraph, keep paragraph gaps as blank lines (\\n\\n). "
        "Transcribe EVERY numbered handwritten response COMPLETELY — NEVER skip, truncate, or omit any paragraph, sentence, or word. "
        'If a page starts at 21, use key "21", never renumber from "1". '
        "If a number is written and the answer beside it is blank, return that number with empty text. "
        "Never invent missing text, never fill a blank number from the next answer, and never shift numbers. "
        "If a numbered answer continues from the previous page, keep the same item number and transcribe the continuation in full. "
        "Keep the candidate's own spelling and wording so they can edit the booklet. "
        "Do not rewrite answers. Mark needs_review true when a word is unclear, overwritten, or partly cut off. "
        'Return ONLY JSON: {"explicit_header": true|false, "section": "TAT"|"WAT"|"SRT"|"SDT", '
        '"items": [{"number": 1, "text": "...", "confidence": 0.0-1.0, "needs_review": false, "review_reason": ""}]}.'
    )
    raw_json = _call_vision_model(
        system_prompt=system_prompt,
        user_text=f"Transcribe page {page_index} of {total_pages} of the psychology answer booklet into JSON:",
        images_b64=[b64],
        json_mode=True,
        json_schema=BOOKLET_PAGE_SCHEMA,
    )
    try:
        content = parse_json_object(raw_json, "booklet OCR")
    except ValueError as exc:
        raise OCREngineError("Invalid JSON object from booklet OCR.") from exc
    return content


def _resolve_booklet_section(
    detected_section: str | None,
    explicit_header: bool,
    previous_section: str | None,
    items: dict[str, str],
    embedded_text: str,
    page_index: int,
) -> str:
    """Prevent continuation pages (especially TAT pages 2-6) from leaking into WAT/SRT."""
    header_sec = _detect_explicit_section_header(embedded_text)
    if header_sec:
        return header_sec

    sec = detected_section
    nums = [int(k) for k in items if k.isdigit()]
    max_num = max(nums) if nums else 0
    avg_len = (sum(len(v) for v in items.values()) / len(items)) if items else 0.0

    # Never jump backwards in TAT -> WAT -> SRT -> SDT order
    if previous_section in _SECTION_ORDER and sec in _SECTION_ORDER:
        if _SECTION_ORDER.index(sec) < _SECTION_ORDER.index(previous_section):
            sec = previous_section

    # If previous page was TAT and this page has no explicit new header and looks like stories (<=4 items, <=12, longer prose), keep TAT
    if previous_section == "TAT" and not explicit_header:
        if len(items) <= 4 and max_num <= 12 and (avg_len >= 120 or sec in ("WAT", "SRT", None)):
            return "TAT"

    # If still in WAT/SRT continuation without an explicit header, keep previous section unless numbers clearly reset
    if previous_section in ("WAT", "SRT") and not explicit_header and sec != previous_section:
        if max_num > 12:
            return previous_section

    return sec or previous_section or _detect_section_from_text(embedded_text, page_index)


def iter_booklet_pages_from_pdf(pdf_bytes: bytes):
    """Yield per-page extracted {page, total_pages, section, items, engine} events as each page finishes."""
    try:
        import pymupdf
    except ImportError as exc:
        raise OCREngineError("PyMuPDF is not installed for PDF OCR.") from exc

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if len(doc) == 0:
            raise OCREngineError("Uploaded booklet PDF has no pages.")

        total_pages = len(doc)
        rendered_pages: list[tuple[int, bytes, str]] = []
        for idx, page in enumerate(doc, start=1):
            pix = page.get_pixmap(dpi=190, colorspace=pymupdf.csGRAY)
            jpg_bytes = pix.tobytes("jpeg", jpg_quality=88)
            embedded_text = page.get_text("text").strip()
            rendered_pages.append((idx, jpg_bytes, embedded_text))
    finally:
        doc.close()

    def _ocr_single_page(page_tuple: tuple[int, bytes, str]):
        idx, img_bytes, emb_text = page_tuple
        sec_out: str | None = None
        exp_hdr = False
        parsed_items: dict[str, str] = {}
        item_meta: dict[str, dict[str, object]] = {}
        eng = _vision_engine_label()
        try:
            res = _extract_booklet_page_with_vision(
                img_bytes,
                idx,
                previous_section=None,
                total_pages=total_pages,
            )
            exp_hdr = bool(res.get("explicit_header", False))
            sec_raw = str(res.get("section", "")).strip().upper()
            for candidate_sec in _SECTION_ORDER:
                if candidate_sec in sec_raw:
                    sec_out = candidate_sec
                    break
            raw_items = res.get("items")
            parsed_items, item_meta = _ingest_booklet_items(raw_items)
            parsed_items = _recover_numbered_booklet_items(parsed_items)
        except (urllib.error.URLError, TimeoutError, OCREngineError, json.JSONDecodeError, KeyError, ValueError):
            pass

        if not parsed_items:
            raw_text = ""
            try:
                raw_text = _extract_with_vision_model(img_bytes)
                eng = _vision_engine_label()
            except OCREngineError:
                try:
                    raw_text = _extract_with_tesseract(img_bytes, suffix=".jpg")
                    eng = "tesseract"
                except OCREngineError:
                    raw_text = emb_text
                    if raw_text:
                        eng = "pymupdf_text"
            if raw_text:
                emb_text = raw_text
                parsed_items = _recover_numbered_booklet_items(
                    _parse_numbered_items_from_text(raw_text)
                )

        return idx, sec_out, exp_hdr, parsed_items, item_meta, emb_text, eng

    tat_seen_max = 0
    previous_section: str | None = None
    max_workers = min(2, total_pages)
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for idx, section, explicit_header, items, item_meta, embedded_text, page_engine in pool.map(
            _ocr_single_page, rendered_pages
        ):
            resolved_section = _resolve_booklet_section(
                detected_section=section,
                explicit_header=explicit_header,
                previous_section=previous_section,
                items=items,
                embedded_text=embedded_text,
                page_index=idx,
            )

            filtered_items: dict[str, str] = {}
            review: dict[str, str] = {}
            if resolved_section in _SECTION_MAX_ITEMS and items:
                max_allowed = _SECTION_MAX_ITEMS[resolved_section]
                if resolved_section == "TAT" and tat_seen_max > 0 and "1" in items and tat_seen_max < max_allowed:
                    shifted: dict[str, str] = {}
                    shifted_meta: dict[str, dict[str, object]] = {}
                    for k, v in items.items():
                        if k.isdigit():
                            new_key = str(tat_seen_max + int(k))
                            shifted[new_key] = v
                            if k in item_meta:
                                shifted_meta[new_key] = item_meta[k]
                    items = shifted
                    item_meta = shifted_meta

                for k, v in items.items():
                    if k.isdigit() and 1 <= int(k) <= max_allowed:
                        filtered_items[k] = v
                        if v:
                            reason = review_reason_for_text(v, item_meta.get(k))
                            if reason:
                                review[k] = reason
                            if resolved_section == "TAT":
                                tat_seen_max = max(tat_seen_max, int(k))

            previous_section = resolved_section
            yield {
                "page": idx,
                "total_pages": total_pages,
                "section": resolved_section,
                "items": filtered_items,
                "review": review,
                "engine": page_engine,
            }


def extract_text_from_pdf(
    pdf_bytes: bytes,
    test_type: str | None = None,
) -> dict[str, str]:
    """Render each PDF page and transcribe handwritten/printed text via OCR."""
    try:
        import pymupdf
    except ImportError as exc:
        raise OCREngineError("PyMuPDF is not installed for PDF OCR.") from exc

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if len(doc) == 0:
            raise OCREngineError("Uploaded PDF has no pages.")

        total_pages = len(doc)
        page_texts: list[str] = []
        engines_used: list[str] = []
        for idx, page in enumerate(doc, start=1):
            pix = page.get_pixmap(dpi=180, colorspace=pymupdf.csGRAY)
            jpg_bytes = pix.tobytes("jpeg", jpg_quality=82)
            try:
                res = extract_text_from_image(jpg_bytes, filename=f"page_{idx}.jpg", test_type=test_type)
                txt = res["extracted_text"].strip()
                engines_used.append(res["engine"])
            except OCREngineError:
                txt = page.get_text("text").strip()
                if txt:
                    engines_used.append("pymupdf_text")
            if txt:
                if total_pages > 1:
                    page_texts.append(f"--- Page {idx} ---\n{txt}")
                else:
                    page_texts.append(txt)
    finally:
        doc.close()

    if not page_texts:
        raise OCREngineError("Could not extract any text from the uploaded PDF.")

    engine = engines_used[0] if engines_used else _vision_engine_label()
    return {
        "extracted_text": "\n\n".join(page_texts),
        "engine": f"pdf+{engine}",
    }


def _format_piq_value(val: object, indent: int = 0) -> str | None:
    """Convert nested JSON dicts/lists returned by vision OCR into clean human-readable text."""
    if val is None:
        return None
    if isinstance(val, str):
        cleaned = val.strip()
        return cleaned or None
    if isinstance(val, (int, float, bool)):
        return str(val)
    if isinstance(val, list):
        lines: list[str] = []
        for item in val:
            formatted = _format_piq_value(item, indent=indent)
            if formatted:
                if "\n" in formatted or indent > 0:
                    lines.append(formatted)
                else:
                    lines.append(f"- {formatted}")
        return "\n".join(lines).strip() or None
    if isinstance(val, dict):
        lines = []
        for k, v in val.items():
            if v is None or v == "" or v == [] or v == {}:
                continue
            label = str(k).replace("_", " ").strip().title()
            if isinstance(v, dict):
                nested = _format_piq_value(v, indent=indent + 1)
                if nested:
                    # Single-level nested dict: put section header then indented fields
                    lines.append(f"{label}:")
                    for subline in nested.splitlines():
                        lines.append(f"  {subline}")
            elif isinstance(v, list):
                nested = _format_piq_value(v, indent=indent + 1)
                if nested:
                    if "\n" in nested:
                        lines.append(f"{label}:")
                        for subline in nested.splitlines():
                            lines.append(f"  {subline}")
                    else:
                        lines.append(f"{label}: {nested}")
            else:
                text = str(v).strip()
                if text and text.lower() != "none":
                    lines.append(f"{label}: {text}")
        return "\n".join(lines).strip() or None
    return str(val).strip() or None


def extract_piq_fields_from_pdf(pdf_bytes: bytes) -> dict[str, str | None]:
    """Extract structured PIQ fields from a handwritten or printed PIQ PDF."""
    try:
        import pymupdf
    except ImportError as exc:
        raise OCREngineError("PyMuPDF is not installed for PIQ extraction.") from exc

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if len(doc) == 0:
            return {}

        page_images_b64: list[str] = []
        fallback_texts: list[str] = []

        for page in list(doc)[:4]:
            pix = page.get_pixmap(dpi=165, colorspace=pymupdf.csGRAY)
            jpg_bytes = _preprocess_for_handwriting(pix.tobytes("jpeg", jpg_quality=82))
            page_images_b64.append(base64.b64encode(jpg_bytes).decode("ascii"))
            txt = page.get_text("text").strip()
            if txt:
                fallback_texts.append(txt)

        system_prompt = (
            "Transcribe the candidate's handwritten or printed SSB PIQ (Personal Information Questionnaire) "
            "form accurately into JSON with keys: "
            '"education_summary", "activities_and_sports", "responsibilities_held", "achievements". '
            "Each value must be a clean, human-readable plain text summary (NOT nested JSON objects or arrays). "
            "Do not invent or assume anything not written on the form. Use null or empty string if a section is blank."
        )

        try:
            raw_json = _call_vision_model(
                system_prompt=system_prompt,
                user_text="Extract the PIQ form fields from these pages into JSON:",
                images_b64=page_images_b64,
                json_mode=True,
                json_schema=PIQ_FIELDS_SCHEMA,
            )
            data = parse_json_object(raw_json, "PIQ OCR")
            if isinstance(data, dict):
                return {
                    "education_summary": _format_piq_value(data.get("education_summary")),
                    "activities_and_sports": _format_piq_value(data.get("activities_and_sports")),
                    "responsibilities_held": _format_piq_value(data.get("responsibilities_held")),
                    "achievements": _format_piq_value(data.get("achievements")),
                }
        except Exception:
            pass

        # Fallback to Tesseract on page 1 or embedded PDF text
        if not fallback_texts:
            try:
                first_png = doc[0].get_pixmap(dpi=150, colorspace=pymupdf.csGRAY).tobytes("png")
                tess = _extract_with_tesseract(first_png, suffix=".png")
                if tess:
                    fallback_texts.append(tess)
            except Exception:
                pass
    finally:
        doc.close()

    if fallback_texts:
        return {
            "education_summary": "\n".join(fallback_texts)[:2000],
            "activities_and_sports": None,
            "responsibilities_held": None,
            "achievements": None,
        }
    return {}


def extract_text_from_image(
    image_bytes: bytes,
    filename: str = "sheet.png",
    test_type: str | None = None,
) -> dict[str, str]:
    """Extract handwritten/printed response text using the configured vision model with Tesseract fallback."""
    suffix = Path(filename).suffix.lower() or ".png"
    processed_bytes = _preprocess_for_handwriting(image_bytes)
    try:
        text = _extract_with_vision_model(processed_bytes, test_type=test_type)
        return {"extracted_text": text, "engine": _vision_engine_label()}
    except (urllib.error.URLError, TimeoutError, OCREngineError, json.JSONDecodeError, KeyError):
        pass

    try:
        text = _extract_with_tesseract(image_bytes, suffix=suffix)
        return {"extracted_text": text, "engine": "tesseract"}
    except (OSError, subprocess.SubprocessError, OCREngineError) as exc:
        raise OCREngineError(f"OCR extraction failed: {exc}") from exc
