"""Benchmark Ling 3.0 Flash, Ling 3.1 Flash, and Gemini 2.5 Flash Lite on identical Lecturette inputs.

Usage:
    OPENROUTER_API_KEY=sk-or-... python3 backend/scripts/benchmark_lecturette_models.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from statistics import mean
from time import perf_counter

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from app.lecturette.evaluator import (  # noqa: E402
    _COMPACT_SYSTEM_PROMPT,
    build_user_prompt,
    parse_and_validate_llm_json,
    resolve_openrouter_key,
)
from app.lecturette.openrouter_client import run_chat_analysis_openrouter  # noqa: E402
from app.lecturette.schemas import AssessmentMetadata, SpeechMetrics  # noqa: E402

MODELS = [
    "inclusionai/ling-3.0-flash",
    "inclusionai/ling-3.1-flash",
    "google/gemini-2.5-flash-lite",
]

SAMPLE_CASES = [
    {
        "topic": "Cybersecurity Challenges for India",
        "level": "Defence",
        "duration_seconds": 172,
        "transcript": (
            "Good morning friends. Today my topic is cybersecurity challenges for India. "
            "With Digital India, UPI payments, power grids, and defence networks are all connected. "
            "If we talk about threats, ransomware attacks on hospitals and phishing targeting rural users "
            "are growing. Um, India has CERT-In and the National Cyber Security Coordinator to handle incidents. "
            "We need three practical steps: first, regular security audits of critical infrastructure; "
            "second, cyber awareness in schools and colleges; and third, indigenous tools so we reduce "
            "foreign software dependency. To conclude, cyber resilience is as vital as border security."
        ),
        "metrics": SpeechMetrics(
            words_per_minute=132.0,
            speaking_duration_seconds=154.0,
            silence_duration_seconds=18.0,
            pause_count=7,
            long_pause_count=1,
            average_pause_seconds=1.1,
            longest_pause_seconds=2.4,
            filler_word_count=1,
            filler_words=["um"],
            pitch_variation_hz=24.5,
            speech_to_silence_ratio=8.55,
        ),
    },
    {
        "topic": "Role of Youth in Nation Building",
        "level": "Easy",
        "duration_seconds": 115,
        "transcript": (
            "Uh actually youth is the future of India. Like we have many young people. "
            "If youth work hard then country will grow. Um I also like playing cricket with my friends "
            "and watching movies on weekends. So basically education is important and discipline is good. "
            "Yeah that is all I want to say."
        ),
        "metrics": SpeechMetrics(
            words_per_minute=98.0,
            speaking_duration_seconds=84.0,
            silence_duration_seconds=31.0,
            pause_count=11,
            long_pause_count=4,
            average_pause_seconds=2.3,
            longest_pause_seconds=4.5,
            filler_word_count=5,
            filler_words=["uh", "actually", "like", "um", "basically"],
            pitch_variation_hz=10.2,
            speech_to_silence_ratio=2.71,
        ),
    },
]


def main() -> None:
    api_key = resolve_openrouter_key() or os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        print("Error: set OPENROUTER_API_KEY or AI_API_KEY to run the live benchmark.")
        sys.exit(1)

    rows: list[dict[str, object]] = []
    for model in MODELS:
        valid_count = 0
        latencies: list[int] = []
        costs: list[float] = []
        scores: list[int] = []
        for idx, case in enumerate(SAMPLE_CASES):
            prompt = build_user_prompt(
                topic_title=case["topic"],
                topic_level=case["level"],
                duration_seconds=case["duration_seconds"],
                transcript=case["transcript"],
                metrics=case["metrics"],
            )
            t0 = perf_counter()
            try:
                resp = run_chat_analysis_openrouter(
                    api_key=api_key,
                    model=model,
                    system_prompt=_COMPACT_SYSTEM_PROMPT,
                    user_prompt=prompt,
                    max_tokens=1800,
                    temperature=0.2,
                )
                meta = AssessmentMetadata(
                    analysis_model=resp.model,
                    analysis_provider="openrouter",
                    processing_time_ms=resp.processing_time_ms,
                    input_tokens=resp.input_tokens,
                    output_tokens=resp.output_tokens,
                    estimated_api_cost_usd=resp.estimated_cost_usd,
                    actual_api_cost_usd=resp.actual_cost_usd,
                )
                parsed = parse_and_validate_llm_json(
                    resp.content,
                    assessment_id=f"bench-{idx}",
                    topic=case["topic"],
                    duration_seconds=case["duration_seconds"],
                    raw_transcript=case["transcript"],
                    speech_metrics=case["metrics"],
                    metadata=meta,
                )
                valid_count += 1
                scores.append(parsed.overall_score)
                latencies.append(int((perf_counter() - t0) * 1000))
                costs.append(resp.actual_cost_usd or resp.estimated_cost_usd or 0.0)
            except Exception as exc:
                print(f"[{model}] case {idx} FAILED: {exc}")

        rows.append(
            {
                "model": model,
                "json_valid": f"{valid_count}/{len(SAMPLE_CASES)}",
                "avg_latency_ms": round(mean(latencies), 1) if latencies else None,
                "avg_cost_usd": round(mean(costs), 6) if costs else None,
                "scores": scores,
            }
        )

    print(json.dumps(rows, indent=2))


if __name__ == "__main__":
    main()
