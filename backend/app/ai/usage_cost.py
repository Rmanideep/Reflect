"""Estimate AI inference cost from token counts for billing analysis."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ModelRates:
    """USD per 1M tokens (paid-tier list prices used for estimates)."""

    input_per_million: float
    output_per_million: float


# List prices checked December 2026. Output rates also apply to thinking tokens.
_DEFAULT_FLASH_LITE = ModelRates(input_per_million=0.30, output_per_million=2.50)
_LEGACY_FLASH_LITE = ModelRates(input_per_million=0.10, output_per_million=0.40)
_FLASH = ModelRates(input_per_million=0.75, output_per_million=3.75)

# Longer prefixes first so "gemini-3.5-flash-lite" never matches "gemini-3.5-flash".
_MODEL_RATE_PREFIXES: tuple[tuple[str, ModelRates], ...] = (
    ("gemini-4-hydrogen", ModelRates(input_per_million=1.50, output_per_million=7.50)),
    ("gemini-4-neon", ModelRates(input_per_million=3.00, output_per_million=15.00)),
    ("gemini-4-carbon", ModelRates(input_per_million=4.00, output_per_million=20.00)),
    ("gemini-4-argon", ModelRates(input_per_million=4.00, output_per_million=20.00)),
    ("gemini-3.5-flash-lite", _DEFAULT_FLASH_LITE),
    ("gemini-3.1-flash-lite", _DEFAULT_FLASH_LITE),
    ("gemini-2.5-flash-lite", _LEGACY_FLASH_LITE),
    ("gemini-3.8-flash", ModelRates(input_per_million=0.825, output_per_million=4.125)),
    ("gemini-3.7-flash", _FLASH),
    ("gemini-3.6-flash", _FLASH),
    ("gemini-3.5-flash", ModelRates(input_per_million=1.50, output_per_million=9.00)),
    ("gemini-3-flash", ModelRates(input_per_million=0.50, output_per_million=3.00)),
    ("gemini-2.5-flash", ModelRates(input_per_million=0.30, output_per_million=2.50)),
    ("gemma-", _LEGACY_FLASH_LITE),
    ("qwen4-max", ModelRates(input_per_million=1.425, output_per_million=4.275)),
    ("qwen4-35b-a3b", ModelRates(input_per_million=0.02, output_per_million=0.15)),
    ("qwen3.8-flash", ModelRates(input_per_million=0.15, output_per_million=0.47)),
    ("ling-3.2-flash", ModelRates(input_per_million=0.30, output_per_million=0.90)),
    ("lingsante-3.1-air-vl", ModelRates(input_per_million=0.12, output_per_million=0.36)),
)


def _env_override(cleaned_model: str) -> ModelRates | None:
    """*_PRICE_* from .env win for their configured model (and dated variants of it)."""
    from app.core.config import get_settings

    settings = get_settings()
    configs = [settings.ai, settings.ocr, *settings.stage_models.values()]
    configs.extend(cfg for cfg in (settings.escalation, settings.practice) if cfg is not None)
    for cfg in configs:
        configured = (cfg.model or "").strip().lower()
        if not configured or not cleaned_model.startswith(configured):
            continue
        if cfg.input_price_per_million is None and cfg.output_price_per_million is None:
            continue
        listed = _listed_rates(cleaned_model)
        return ModelRates(
            input_per_million=(
                cfg.input_price_per_million
                if cfg.input_price_per_million is not None
                else listed.input_per_million
            ),
            output_per_million=(
                cfg.output_price_per_million
                if cfg.output_price_per_million is not None
                else listed.output_per_million
            ),
        )
    return None


def rates_for_model(model: str | None) -> ModelRates:
    """Rates from .env when set for this model, else the built-in list; default to Flash-Lite pricing."""
    cleaned = (model or "").strip().lower()
    if not cleaned or cleaned in {"rule_v1", "deterministic"}:
        return ModelRates(input_per_million=0.0, output_per_million=0.0)
    return _env_override(cleaned) or _listed_rates(cleaned)


def _listed_rates(cleaned: str) -> ModelRates:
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
