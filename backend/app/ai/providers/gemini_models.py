"""Free-tier Gemini model order.

The configured model is always tried first. If that model is out of quota or
not available on the key, the next model in this list is used. Nothing here
calls the network.
"""

FREE_TIER_MODEL_PRIORITY: tuple[str, ...] = (
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash",
    "gemini-1.5-flash-8b",
)


def ordered_models(primary: str | None) -> list[str]:
    """Return the primary model, then the free-tier backups, without duplicates."""
    chain: list[str] = []
    for name in (primary, *FREE_TIER_MODEL_PRIORITY):
        cleaned = (name or "").strip()
        if cleaned and cleaned not in chain:
            chain.append(cleaned)
    return chain


def should_try_next_model(status_code: int, body: str) -> bool:
    """True when another Gemini model might still succeed for this key."""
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
    )
    return status_code in (400, 403) and any(token in lowered for token in quota_or_missing)
