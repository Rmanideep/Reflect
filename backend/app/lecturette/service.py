"""AI speech analysis (Pro only) and PDF export (Free + Pro) for SSB Lecturette attempts."""

from __future__ import annotations

import base64
from datetime import datetime
import json
import os
import re
from typing import Any
import urllib.error
import urllib.request

from app.ai.providers.base import LLMProviderError
from app.ai.providers.gemini_provider import GeminiProvider
from app.ai.providers.openai_compatible_provider import OpenAICompatibleProvider
from app.ai.providers.registry import get_llm_provider, get_practice_provider
from app.core.config import get_settings

LECTURETTE_GEMINI_MODEL = "gemini-3.1-flash-lite"
LECTURETTE_OPENROUTER_MODEL = "google/gemini-3.1-flash-lite"


def _audio_mime_to_format(audio_mime: str) -> str:
    """Convert a browser/upload audio MIME type into OpenRouter input_audio format."""
    base = (audio_mime or "audio/webm").split(";", 1)[0].strip().lower()
    mapping = {
        "audio/webm": "webm",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/mp4": "mp4",
        "audio/x-m4a": "m4a",
        "audio/m4a": "m4a",
        "audio/ogg": "ogg",
        "audio/flac": "flac",
    }
    return mapping.get(base, "webm")
from app.evaluation_engine.cross_test import OFFICIAL_15_OLQS, normalize_olq
from app.evaluation_engine.pdf_report import (
    ACCENT,
    CONTENT_W,
    INK,
    MUTED,
    _PdfBuilder,
)

_SYSTEM_PROMPT = f"""You are a senior Indian Armed Forces SSB Group Testing Officer (GTO) evaluating a candidate's 3-minute Lecturette talk.

Evaluate BOTH content structure AND real spoken delivery metrics provided (WPM, filler words, pauses, voice modulation/dynamic range highs and lows).

Rules:
- Never invent facts the candidate did not say.
- Tag OLQs using ONLY the 15 official Indian Armed Forces OLQs: {", ".join(OFFICIAL_15_OLQS)}.
- Give concrete, realistic daily speaking habits to fix filler words, pacing, or flat modulation.
- Respond ONLY with valid JSON:
{{
  "olqs": ["Power of Expression", "Organizing Ability"],
  "structure": {{
    "intro": "1 crisp sentence on how strong/clear the opening was.",
    "body": "1 crisp sentence on logical flow, depth, and examples.",
    "conclusion": "1 crisp sentence on how cleanly the talk closed."
  }},
  "delivery": {{
    "pacing": "Comment on WPM and pauses (ideal SSB Lecturette pace: 120-150 WPM).",
    "modulation": "Comment on vocal highs, lows, and energy based on dynamic range dB.",
    "fillers": "Comment on filler words observed and how cleanly they spoke."
  }},
  "strengths": "1-2 sentences on what worked well.",
  "improvements": ["specific improvement 1", "specific improvement 2"],
  "habits": ["daily speaking habit 1", "daily speaking habit 2"],
  "better_opening": "A sharper, natural 1-2 sentence opening hook (no clichés like 'Respected GTO and my friends')."
}}"""


def analyze_lecturette_talk(
    *,
    topic_title: str,
    topic_level: str,
    speech_text: str,
    duration_seconds: int,
    speech_metrics: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run AI GTO content + delivery analysis on a single Lecturette talk (Pro users only)."""
    cleaned = speech_text.strip()
    if len(cleaned.split()) < 10:
        raise ValueError("Record or write at least 10 words of your talk before analyzing.")

    settings = get_settings()
    ai_provider = (settings.ai.provider or "").strip().lower()
    ai_api_key = (settings.ai.api_key or "").strip()
    gemini_key = (
        os.getenv("GEMINI_API_KEY", "").strip()
        or (ai_api_key if ai_provider == "gemini" else "")
        or ""
    ).strip()

    if ai_provider == "openrouter" and ai_api_key:
        provider = OpenAICompatibleProvider(
            provider_name="openrouter",
            api_key=ai_api_key,
            model=LECTURETTE_OPENROUTER_MODEL,
            extra_headers={"X-Title": "Reflect", "HTTP-Referer": settings.frontend_url or ""},
        )
    elif gemini_key:
        provider = GeminiProvider(api_key=gemini_key, model=LECTURETTE_GEMINI_MODEL)
    else:
        provider = get_practice_provider() or get_llm_provider()
    mins, secs = divmod(max(0, duration_seconds), 60)
    metrics_block = (
        json.dumps(speech_metrics, indent=2)
        if speech_metrics
        else "No live microphone metrics captured (typed/uploaded script)."
    )
    user_prompt = (
        f"Topic: {topic_title} ({topic_level})\n"
        f"Duration spoken: {mins}m {secs:02d}s (target: 3m 00s, warning bell at 2m 30s)\n"
        f"Speech delivery metrics:\n{metrics_block}\n\n"
        f"Candidate exact transcript:\n{cleaned}"
    )

    response = provider.generate_json(_SYSTEM_PROMPT, user_prompt)
    raw = re.sub(r",\s*([\]}])", r"\1", response.content.strip())
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for lecturette analysis: {exc}") from exc

    if not isinstance(parsed, dict):
        raise LLMProviderError("AI returned an unexpected non-object response.")

    olqs: list[str] = []
    for item in parsed.get("olqs") or []:
        canon = normalize_olq(str(item))
        if canon and canon not in olqs:
            olqs.append(canon)

    struct_raw = parsed.get("structure") if isinstance(parsed.get("structure"), dict) else {}
    deliv_raw = parsed.get("delivery") if isinstance(parsed.get("delivery"), dict) else {}
    improvements = [
        str(x).strip()
        for x in (parsed.get("improvements") if isinstance(parsed.get("improvements"), list) else [])
        if str(x).strip()
    ][:5]
    habits = [
        str(x).strip()
        for x in (parsed.get("habits") if isinstance(parsed.get("habits"), list) else [])
        if str(x).strip()
    ][:4]

    return {
        "olqs": olqs,
        "structure": {
            "intro": str(struct_raw.get("intro") or "").strip(),
            "body": str(struct_raw.get("body") or "").strip(),
            "conclusion": str(struct_raw.get("conclusion") or "").strip(),
        },
        "delivery": {
            "pacing": str(deliv_raw.get("pacing") or "").strip(),
            "modulation": str(deliv_raw.get("modulation") or "").strip(),
            "fillers": str(deliv_raw.get("fillers") or "").strip(),
        },
        "strengths": str(parsed.get("strengths") or "").strip(),
        "improvements": improvements,
        "habits": habits,
        "better_opening": str(parsed.get("better_opening") or "").strip(),
        "model_provider": response.model_provider,
        "model_identifier": response.model_identifier,
    }


def _normalize_analysis_payload(parsed: dict[str, Any]) -> dict[str, Any]:
    olqs: list[str] = []
    for item in parsed.get("olqs") or []:
        canon = normalize_olq(str(item))
        if canon and canon not in olqs:
            olqs.append(canon)

    struct_raw = parsed.get("structure") if isinstance(parsed.get("structure"), dict) else {}
    deliv_raw = parsed.get("delivery") if isinstance(parsed.get("delivery"), dict) else {}
    improvements = [
        str(x).strip()
        for x in (parsed.get("improvements") if isinstance(parsed.get("improvements"), list) else [])
        if str(x).strip()
    ][:5]
    habits = [
        str(x).strip()
        for x in (parsed.get("habits") if isinstance(parsed.get("habits"), list) else [])
        if str(x).strip()
    ][:4]

    return {
        "olqs": olqs,
        "structure": {
            "intro": str(struct_raw.get("intro") or "").strip(),
            "body": str(struct_raw.get("body") or "").strip(),
            "conclusion": str(struct_raw.get("conclusion") or "").strip(),
        },
        "delivery": {
            "pacing": str(deliv_raw.get("pacing") or "").strip(),
            "modulation": str(deliv_raw.get("modulation") or "").strip(),
            "fillers": str(deliv_raw.get("fillers") or "").strip(),
        },
        "strengths": str(parsed.get("strengths") or "").strip(),
        "improvements": improvements,
        "habits": habits,
        "better_opening": str(parsed.get("better_opening") or "").strip(),
    }


def analyze_lecturette_with_audio(
    *,
    topic_title: str,
    topic_level: str,
    speech_text: str,
    duration_seconds: int,
    audio_bytes: bytes,
    audio_mime: str,
    speech_metrics: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str]:
    """Use Gemini 3.1 Flash Lite audio + transcript (via OpenRouter or direct Gemini) for GTO analysis."""
    settings = get_settings()
    ai_provider = (settings.ai.provider or "").strip().lower()
    ai_api_key = (settings.ai.api_key or "").strip()
    gemini_key = (
        os.getenv("GEMINI_API_KEY", "").strip()
        or (ai_api_key if ai_provider == "gemini" else "")
        or ""
    ).strip()
    use_openrouter = ai_provider == "openrouter" and bool(ai_api_key)
    if not use_openrouter and not gemini_key:
        return (
            analyze_lecturette_talk(
                topic_title=topic_title,
                topic_level=topic_level,
                speech_text=speech_text,
                duration_seconds=duration_seconds,
                speech_metrics=speech_metrics,
            ),
            speech_text.strip(),
        )

    mins, secs = divmod(max(0, duration_seconds), 60)
    metrics_block = (
        json.dumps(speech_metrics, indent=2)
        if speech_metrics
        else "No live mic meter metrics captured."
    )
    prompt = (
        f"Topic: {topic_title} ({topic_level})\n"
        f"Duration spoken: {mins}m {secs:02d}s (target: 3m 00s, warning bell at 2m 30s)\n"
        f"Live microphone metrics:\n{metrics_block}\n\n"
        f"Candidate draft/edited transcript (may have recognition errors):\n{speech_text.strip()}\n\n"
        "Listen carefully to the attached audio recording AND compare it with the draft transcript.\n"
        "First produce an accurate verbatim transcript in JSON key \"accurate_transcript\".\n"
        "Then evaluate BOTH content structure AND real voice delivery (actual tone, pauses, confidence, "
        "clarity, filler words like um/uh/like, pronunciation, and vocal energy/modulation).\n"
        "Return ONLY valid JSON with all keys from the system prompt plus \"accurate_transcript\"."
    )
    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")

    if use_openrouter:
        model = LECTURETTE_OPENROUTER_MODEL
        model_provider = "openrouter"
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "input_audio",
                            "input_audio": {
                                "data": audio_b64,
                                "format": _audio_mime_to_format(audio_mime),
                            },
                        },
                    ],
                },
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        }
        req = urllib.request.Request(
            "https://openrouter.ai/api/v1/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {ai_api_key}",
                "Content-Type": "application/json",
                "X-Title": "Reflect",
                "HTTP-Referer": settings.frontend_url or "",
            },
            method="POST",
        )
    else:
        model = LECTURETTE_GEMINI_MODEL
        model_provider = "gemini"
        payload = {
            "systemInstruction": {"parts": [{"text": _SYSTEM_PROMPT}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {
                            "inlineData": {
                                "mimeType": audio_mime or "audio/webm",
                                "data": audio_b64,
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={gemini_key}"
        )
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )

    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            body = json.loads(resp.read().decode("utf-8") or "{}")
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as exc:
        # Clean fallback to text-only analysis if audio endpoint fails transiently.
        if len(speech_text.strip().split()) >= 10:
            return (
                analyze_lecturette_talk(
                    topic_title=topic_title,
                    topic_level=topic_level,
                    speech_text=speech_text,
                    duration_seconds=duration_seconds,
                    speech_metrics=speech_metrics,
                ),
                speech_text.strip(),
            )
        raise LLMProviderError(f"Audio analysis request failed: {exc}") from exc

    if use_openrouter:
        try:
            content = body["choices"][0]["message"]["content"]
            text_out = content if isinstance(content, str) else json.dumps(content)
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMProviderError("Unexpected OpenRouter response for audio analysis.") from exc
    else:
        text_out = ""
        for cand in body.get("candidates") or []:
            for part in (cand.get("content") or {}).get("parts") or []:
                if isinstance(part, dict) and part.get("text"):
                    text_out += part["text"]

    cleaned_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", text_out.strip())
    cleaned_json = re.sub(r",\s*([\]}])", r"\1", cleaned_json.strip())
    try:
        parsed = json.loads(cleaned_json)
    except json.JSONDecodeError as exc:
        raise LLMProviderError(f"AI returned invalid JSON for audio analysis: {exc}") from exc
    if not isinstance(parsed, dict):
        raise LLMProviderError("AI returned an unexpected non-object response.")

    accurate = str(parsed.get("accurate_transcript") or "").strip()
    final_transcript = accurate if len(accurate.split()) >= 5 else speech_text.strip()
    result = _normalize_analysis_payload(parsed)
    result["model_provider"] = model_provider
    result["model_identifier"] = model
    return result, final_transcript


def build_lecturette_pdf(
    *,
    topic_title: str,
    topic_level: str,
    prep_notes: str,
    speech_text: str,
    duration_seconds: int,
    candidate_name: str,
    exported_at: datetime,
    include_ai: bool,
    speech_metrics: dict[str, Any] | None = None,
    ai_analysis: dict[str, Any] | None = None,
) -> bytes:
    """Render a clean PDF for one Lecturette attempt (analysis strictly Pro only)."""
    pdf = _PdfBuilder(footer_label=f"Reflect Lecturette - {topic_title}")
    mins, secs = divmod(max(0, duration_seconds), 60)

    pdf.draw_text("GTO LECTURETTE RECORD", fontsize=8.0, color=ACCENT, fontname="hebo", gap_after=2.0)
    pdf.draw_text(topic_title, fontsize=17.0, color=INK, fontname="hebo", gap_after=3.0)
    pdf.draw_text(
        f"{candidate_name}  |  {topic_level}  |  {mins}m {secs:02d}s  |  {exported_at.strftime('%d %b %Y')}",
        fontsize=9.0,
        color=MUTED,
        gap_after=4.0,
    )
    pdf.draw_text(
        "Pro Export (includes speech & AI analysis)" if include_ai else "Recorded Talk Only",
        fontsize=8.2,
        color=ACCENT if include_ai else MUTED,
        gap_after=6.0,
    )
    pdf.draw_divider(gap_before=2.0, gap_after=10.0)

    if prep_notes.strip():
        pdf.draw_text("3-Minute Prep Notes", fontsize=9.0, color=MUTED, fontname="hebo", gap_after=2.0)
        pdf.draw_highlighted_content(prep_notes.strip(), ink_bg=(0.95, 0.96, 0.95), width=CONTENT_W, fontsize=9.2)
        pdf.y += 4.0

    pdf.draw_text("Your Talk / Transcript", fontsize=9.0, color=MUTED, fontname="hebo", gap_after=2.0)
    pdf.draw_highlighted_content(
        speech_text.strip() or "(No talk text recorded.)",
        ink_bg=(0.95, 0.96, 0.95),
        width=CONTENT_W,
        fontsize=9.5,
    )

    if include_ai and isinstance(ai_analysis, dict):
        pdf.draw_divider(gap_before=6.0, gap_after=8.0)
        pdf.draw_text("GTO Speech & AI Analysis (Pro)", fontsize=11.0, color=ACCENT, fontname="hebo", gap_after=4.0)

        olqs = ai_analysis.get("olqs") or []
        if olqs:
            pdf.draw_text("OLQs Shown: " + ", ".join(str(o) for o in olqs), fontsize=8.8, color=ACCENT, fontname="hebo", gap_after=4.0)

        if speech_metrics:
            pdf.draw_table(
                ["Words", "WPM", "Filler Words", "Pauses (>2s)", "Voice Modulation"],
                [[
                    str(speech_metrics.get("word_count", 0)),
                    str(speech_metrics.get("wpm", 0)),
                    str(speech_metrics.get("filler_count", 0)),
                    str(speech_metrics.get("pause_count", 0)),
                    str(speech_metrics.get("modulation_label", "—")),
                ]],
                [CONTENT_W * 0.16, CONTENT_W * 0.14, CONTENT_W * 0.2, CONTENT_W * 0.2, CONTENT_W * 0.3],
            )

        delivery = ai_analysis.get("delivery") or {}
        if isinstance(delivery, dict):
            d_rows = []
            for label, key in (("Pacing", "pacing"), ("Modulation", "modulation"), ("Fillers", "fillers")):
                val = str(delivery.get(key) or "").strip()
                if val:
                    d_rows.append([label, val])
            if d_rows:
                pdf.draw_table(["Delivery", "Feedback"], d_rows, [95.0, CONTENT_W - 95.0])

        struct = ai_analysis.get("structure") or {}
        if isinstance(struct, dict):
            rows = []
            for label, key in (("Introduction", "intro"), ("Body", "body"), ("Conclusion", "conclusion")):
                val = str(struct.get(key) or "").strip()
                if val:
                    rows.append([label, val])
            if rows:
                pdf.draw_table(["Section", "Assessment"], rows, [95.0, CONTENT_W - 95.0])

        strengths = str(ai_analysis.get("strengths") or "").strip()
        if strengths:
            pdf.draw_subheading_with_body("What Worked Well", strengths, title_size=9.5, body_size=9.0)

        improvements = ai_analysis.get("improvements") or []
        if improvements:
            pdf.draw_text("Improvements", fontsize=9.5, color=INK, fontname="hebo", gap_after=2.0)
            for imp in improvements:
                pdf.draw_text(f"- {imp}", fontsize=8.8, color=INK, gap_after=2.0)

        habits = ai_analysis.get("habits") or []
        if habits:
            pdf.draw_text("Daily Speaking Habits", fontsize=9.5, color=ACCENT, fontname="hebo", gap_after=2.0)
            for h in habits:
                pdf.draw_text(f"- {h}", fontsize=8.8, color=INK, gap_after=2.0)

        better_opening = str(ai_analysis.get("better_opening") or "").strip()
        if better_opening:
            pdf.draw_text("Stronger Opening Hook", fontsize=9.5, color=ACCENT, fontname="hebo", gap_after=2.0)
            pdf.draw_highlighted_content(better_opening, ink_bg=(0.89, 0.95, 0.90), width=CONTENT_W, fontsize=9.2)

    return pdf.finalize()
