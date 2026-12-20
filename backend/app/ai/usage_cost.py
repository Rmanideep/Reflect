"""Estimate Gemini (and related) inference cost from token counts for billing analysis."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ModelRates:
    """USD per 1M tokens (paid-tier list prices used for estimates)."""

    input_per_million: float
    output_per_million: float


# Flash-Lite family — primary Reflect eval models. Rates are estimates; override via env in estimator.
_DEFAULT_FLASH_LITE = ModelRates(input_per_million=0.10, output_per_million=0.40)
_FLASH = ModelRates(input_per_million=0.30, output_per_million=2.50)

_MODEL_RATE_PREFIXES: tuple[tuple[str, ModelRates], ...] = (
    ("gemini-3.5-flash-lite", _DEFAULT_FLASH_LITE),
    ("gemini-3.1-flash-lite", _DEFAULT_FLASH_LITE),
    ("gemini-2.5-flash-lite", _DEFAULT_FLASH_LITE),
    ("gemini-3.8-flash", _FLASH),
    ("gemini-3.6-flash", _FLASH),
    ("gemini-3.5-flash", _FLASH),
    ("gemini-3-flash", _FLASH),
    ("gemini-2.5-flash", _FLASH),
    ("gemma-", ModelRates(input_per_million=0.10, output_per_million=0.40)),
)


def rates_for_model(model: str | None) -> ModelRates:
    """Pick list rates from model id; default to Flash-Lite pricing."""
    cleaned = (model or "").strip().lower()
    if not cleaned or cleaned in {"rule_v1", "deterministic"}:
        return ModelRates(input_per_million=0.0, output_per_million=0.0)
    for prefix, rates in _MODEL_RATE_PREFIXES:
        if cleaned.startswith(prefix) or prefix.rstrip("-") in cleaned:
            return rates
    if "flash-lite" in cleaned or "flash_lite" in cleaned:
        return _DEFAULT_FLASH_LITE
    if "flash" in cleaned:
        return _FLASH
    return _DEFAULT_FLASH_LITE


def estimate_cost_usd(
    *,
    model: str | None,
    input_tokens: int,
    output_tokens: int,
    input_rate_override: float | None = None,
    output_rate_override: float | None = None,
) -> float:
    """Return estimated USD cost for one model's token usage (0 when non-billed)."""
    rates = rates_for_model(model)
    in_rate = input_rate_override if input_rate_override is not None else rates.input_per_million
    out_rate = output_rate_override if output_rate_override is not None else rates.output_per_million
    if in_rate <= 0 and out_rate <= 0:
        return 0.0
    return (max(0, input_tokens) / 1_000_000 * in_rate) + (
        max(0, output_tokens) / 1_000_000 * out_rate
    )


def usd_to_micros(amount_usd: float) -> int:
    """Store USD as integer micro-dollars (1 USD = 1_000_000 micros)."""
    return max(0, int(round(amount_usd * 1_000_000)))