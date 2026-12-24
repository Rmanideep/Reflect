import base64
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from time import sleep
import urllib.error
import urllib.request

from app.core.config import get_settings


class OCREngineError(RuntimeError):
    """Raised when no OCR backend is able to extract text from an uploaded sheet."""


def _call_gemini_vision(
    system_prompt: str,
    user_text: str,
    images_b64: list[str],
    json_mode: bool = False,
) -> str:
    """Call Google Gemini Vision REST API for handwritten/printed OCR."""
    settings = get_settings()
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key or api_key.startswith("YOUR_"):
        raise OCREngineError("GEMINI_API_KEY is not configured for OCR.")
    model = (settings.gemini_model or "gemini-3.1-flash-lite").strip()
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )

    parts: list[dict[str, object]] = [{"text": user_text}]
    for b64 in images_b64:
        parts.append({"inlineData": {"mimeType": "image/png", "data": b64}})

    gen_cfg: dict[str, object] = {"temperature": 0.1}
    if json_mode:
        gen_cfg["responseMimeType"] = "application/json"

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": gen_cfg,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    raw_body: str | None = None
    last_exc: Exception | None = None
    timeout_s = float(getattr(settings, "gemini_timeout_seconds", 120.0))
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                raw_body = resp.read().decode("utf-8")
            break
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 503) and attempt < 2:
                sleep(2.0 * (attempt + 1))
                last_exc = exc
                continue
            detail = exc.read().decode("utf-8", errors="ignore")
            raise OCREngineError(f"Gemini Vision OCR failed (HTTP {exc.code}): {detail}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise OCREngineError(f"Gemini Vision OCR connection/timeout failed: {exc}") from exc

    if raw_body is None:
        raise OCREngineError(f"Gemini Vision OCR failed: {last_exc}")

    parsed = json.loads(raw_body)
    candidates = parsed.get("candidates") or []
    if not candidates:
        raise OCREngineError("Gemini Vision OCR returned no candidates.")
    text_parts = (candidates[0].get("content") or {}).get("parts") or []
    text = "".join(str(p.get("text", "")) for p in text_parts).strip()
    if not text:
        raise OCREngineError("Gemini Vision OCR returned empty text.")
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
        # Cap longest side to 1400px so phone photos don't time out in vision OCR
        h, w = gray.shape
        max_dim = 1400
        if max(h, w) > max_dim:
            scale = max_dim / float(max(h, w))
            gray = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        # Normalize uneven lighting/shadows with CLAHE
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        # Gentle sharpening to make pen strokes crisp
        blurred = cv2.GaussianBlur(enhanced, (0, 0), sigmaX=1.2)
        sharpened = cv2.addWeighted(enhanced, 1.4, blurred, -0.4, 0)
        ok, encoded = cv2.imencode(".png", sharpened)
        return encoded.tobytes() if ok else image_bytes
    except Exception:
        return image_bytes


def _extract_with_gemini_vision(image_bytes: bytes, test_type: str | None = None) -> str:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    test_hint = f" for the SSB {test_type} test" if test_type else " for an SSB psychology test"
    system_prompt = (
        "You are an accurate OCR transcription engine. Transcribe all handwritten or printed "
        "candidate responses from the image verbatim, preserving line breaks and numbering. "
        "Do not summarize, correct grammar, or add commentary."
    )
    return _call_gemini_vision(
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


def _parse_numbered_items_from_text(raw_text: str) -> dict[str, str]:
    """Parse numbered lines/blocks (e.g. '01. ...' or '1) ...') into {number_str: text}."""
    items: dict[str, str] = {}
    current_num: str | None = None
    buffer: list[str] = []

    for line in raw_text.splitlines():
        m = re.match(r"^\s*0*(\d{1,2})\s*[.):\-]\s*(.*)$", line)
        if m:
            if current_num is not None and buffer:
                items[current_num] = " ".join(buffer).strip()
            current_num = str(int(m.group(1)))
            rest = m.group(2).strip()
            buffer = [rest] if rest else []
        elif current_num is not None and line.strip():
            buffer.append(line.strip())

    if current_num is not None and buffer:
        items[current_num] = " ".join(buffer).strip()
    return items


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


def _extract_booklet_page_with_gemini(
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
        "Transcribe every numbered handwritten response accurately using the exact item number printed or written on the page "
        '(for example, if a page starts at 21, use key "21", never renumber from "1"). '
        "Skip blank/unanswered numbers — never invent missing text or shift numbers. "
        "Fix only obvious character-recognition/spelling slips without altering the candidate's meaning, tone, or sentence structure. "
        'Return ONLY JSON: {"explicit_header": true|false, "section": "TAT"|"WAT"|"SRT"|"SDT", "items": {"1": "text...", "2": "text..."}}.'
    )
    raw_json = _call_gemini_vision(
        system_prompt=system_prompt,
        user_text=f"Transcribe page {page_index} of {total_pages} of the psychology answer booklet into JSON:",
        images_b64=[b64],
        json_mode=True,
    )
    content = json.loads(raw_json)
    if not isinstance(content, dict):
        raise OCREngineError("Invalid JSON object from Gemini booklet OCR.")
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
    if len(doc) == 0:
        raise OCREngineError("Uploaded booklet PDF has no pages.")

    tat_seen_max = 0
    previous_section: str | None = None
    total_pages = len(doc)

    for idx, page in enumerate(doc, start=1):
        pix = page.get_pixmap(dpi=180)
        png_bytes = pix.tobytes("png")
        embedded_text = page.get_text("text").strip()
        section: str | None = None
        explicit_header = False
        items: dict[str, str] = {}
        page_engine = "gemini_vision"

        try:
            res = _extract_booklet_page_with_gemini(
                png_bytes,
                idx,
                previous_section=previous_section,
                total_pages=total_pages,
            )
            explicit_header = bool(res.get("explicit_header", False))
            sec_raw = str(res.get("section", "")).strip().upper()
            for candidate_sec in _SECTION_ORDER:
                if candidate_sec in sec_raw:
                    section = candidate_sec
                    break
            raw_items = res.get("items")
            if isinstance(raw_items, dict):
                for k, v in raw_items.items():
                    num_match = re.search(r"\d+", str(k))
                    text = _format_piq_value(v) if isinstance(v, (dict, list)) else str(v).strip()
                    if num_match and text:
                        items[str(int(num_match.group(0)))] = text
            elif isinstance(raw_items, list):
                for pos, entry in enumerate(raw_items, start=1):
                    text = _format_piq_value(entry) if isinstance(entry, (dict, list)) else str(entry).strip()
                    if text:
                        items[str(pos)] = text
        except (urllib.error.URLError, TimeoutError, OCREngineError, json.JSONDecodeError, KeyError):
            pass

        if not items:
            raw_text = ""
            try:
                raw_text = _extract_with_tesseract(png_bytes, suffix=".png")
                page_engine = "tesseract"
            except OCREngineError:
                raw_text = embedded_text
                if raw_text:
                    page_engine = "pymupdf_text"
            if raw_text:
                embedded_text = raw_text
                items = _parse_numbered_items_from_text(raw_text)

        resolved_section = _resolve_booklet_section(
            detected_section=section,
            explicit_header=explicit_header,
            previous_section=previous_section,
            items=items,
            embedded_text=embedded_text,
            page_index=idx,
        )

        filtered_items: dict[str, str] = {}
        if resolved_section in _SECTION_MAX_ITEMS and items:
            max_allowed = _SECTION_MAX_ITEMS[resolved_section]
            if resolved_section == "TAT" and tat_seen_max > 0 and "1" in items and tat_seen_max < max_allowed:
                shifted: dict[str, str] = {}
                for k, v in items.items():
                    if k.isdigit():
                        shifted[str(tat_seen_max + int(k))] = v
                items = shifted

            for k, v in items.items():
                if v and k.isdigit() and 1 <= int(k) <= max_allowed:
                    filtered_items[k] = v
                    if resolved_section == "TAT":
                        tat_seen_max = max(tat_seen_max, int(k))

        previous_section = resolved_section
        yield {
            "page": idx,
            "total_pages": total_pages,
            "section": resolved_section,
            "items": filtered_items,
            "engine": page_engine,
        }


def extract_booklet_from_pdf(pdf_bytes: bytes) -> dict[str, object]:
    """Extract structured TAT/WAT/SRT/SDT numbered responses from a scanned Psychology Booklet PDF."""
    booklet: dict[str, dict[str, str]] = {"TAT": {}, "WAT": {}, "SRT": {}, "SDT": {}}
    engines_used: list[str] = []
    total_pages = 0

    for event in iter_booklet_pages_from_pdf(pdf_bytes):
        total_pages = int(event["total_pages"])
        sec = str(event["section"])
        page_items = event["items"]
        if isinstance(page_items, dict) and sec in booklet:
            for k, v in page_items.items():
                booklet[sec][str(k)] = str(v)
            if page_items:
                engines_used.append(str(event["engine"]))

    return {
        "tat": booklet["TAT"],
        "wat": booklet["WAT"],
        "srt": booklet["SRT"],
        "sdt": booklet["SDT"],
        "engine": engines_used[0] if engines_used else "gemini_vision",
        "pages_processed": total_pages,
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
    if len(doc) == 0:
        raise OCREngineError("Uploaded PDF has no pages.")

    page_texts: list[str] = []
    engines_used: list[str] = []
    for idx, page in enumerate(doc, start=1):
        pix = page.get_pixmap(dpi=200)
        png_bytes = pix.tobytes("png")
        try:
            res = extract_text_from_image(png_bytes, filename=f"page_{idx}.png", test_type=test_type)
            txt = res["extracted_text"].strip()
            engines_used.append(res["engine"])
        except OCREngineError:
            txt = page.get_text("text").strip()
            if txt:
                engines_used.append("pymupdf_text")
        if txt:
            if len(doc) > 1:
                page_texts.append(f"--- Page {idx} ---\n{txt}")
            else:
                page_texts.append(txt)

    if not page_texts:
        raise OCREngineError("Could not extract any text from the uploaded PDF.")

    engine = engines_used[0] if engines_used else "gemini_vision"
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
    if len(doc) == 0:
        return {}

    page_images_b64: list[str] = []
    fallback_texts: list[str] = []

    for page in list(doc)[:4]:
        pix = page.get_pixmap(dpi=180)
        png_bytes = _preprocess_for_handwriting(pix.tobytes("png"))
        page_images_b64.append(base64.b64encode(png_bytes).decode("ascii"))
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
        raw_json = _call_gemini_vision(
            system_prompt=system_prompt,
            user_text="Extract the PIQ form fields from these pages into JSON:",
            images_b64=page_images_b64,
            json_mode=True,
        )
        data = json.loads(raw_json)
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
            first_png = doc[0].get_pixmap(dpi=150).tobytes("png")
            tess = _extract_with_tesseract(first_png, suffix=".png")
            if tess:
                fallback_texts.append(tess)
        except Exception:
            pass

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
    """Extract handwritten/printed response text using Gemini Vision with Tesseract fallback."""
    suffix = Path(filename).suffix.lower() or ".png"
    processed_bytes = _preprocess_for_handwriting(image_bytes)
    try:
        text = _extract_with_gemini_vision(processed_bytes, test_type=test_type)
        return {"extracted_text": text, "engine": "gemini_vision"}
    except (urllib.error.URLError, TimeoutError, OCREngineError, json.JSONDecodeError, KeyError):
        pass

    try:
        text = _extract_with_tesseract(image_bytes, suffix=suffix)
        return {"extracted_text": text, "engine": "tesseract"}
    except (OSError, subprocess.SubprocessError, OCREngineError) as exc:
        raise OCREngineError(f"OCR extraction failed: {exc}") from exc
