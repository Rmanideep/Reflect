"""Gemini API model order for one API key.

The configured model is always tried first, then the fallback list. When
AI_FALLBACK_MODELS / OCR_FALLBACK_MODELS is not set, Gemini uses the list
below: newer Flash models before the lighter ones, Gemma last.

IDs checked against the Gemini API model list (December 2026).
Gemini 3.8 Flash-Lite is a speech model, so it is not in this text chain.
"""

FREE_TIER_MODEL_PRIORITY: tuple[str, ...] = (
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-2.5-flash-lite",
    "gemma-4-31b-it",
    "gemma-4-26b-a4b-it",
)


def ordered_models(
    primary: str | None,
    fallbacks: tuple[str, ...] | list[str] = FREE_TIER_MODEL_PRIORITY,
) -> list[str]:
    """Return the primary model, then the fallback models, without duplicates."""
    chain: list[str] = []
    for name in (primary, *fallbacks):
        cleaned = (name or "").strip()
        if cleaned and cleaned not in chain:
            chain.append(cleaned)
    return chain


def should_try_next_model(status_code: int, body: str) -> bool:
    """True when another model might still succeed for this key."""
    if status_code in (404, 429, 503):
        return True
    lowered = body.lower()
    quota_or_missing = (
        "quota",
        "resource_exhausted",
        "rate limit",
        "not found",
        "not supported",
        "is not available",
        "does not exist",
    )
    return status_code in (400, 403) and any(token in lowered for token in quota_or_missing)
