from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parent

PROMPT_FILES: dict[str, tuple[str, str]] = {
    "TAT": ("tat_analysis.md", "tat_analysis_v2"),
    "WAT": ("wat_analysis.md", "wat_analysis_v2"),
    "SRT": ("srt_analysis.md", "srt_analysis_v2"),
    "SDT": ("sdt_analysis.md", "sdt_analysis_v2"),
    "CROSS_TEST": ("cross_test_analysis.md", "cross_test_analysis_v1"),
    "CRITICAL_REVIEW": ("critical_review.md", "critical_review_v1"),
    "REPORT_GENERATION": ("report_generation.md", "report_generation_v1"),
}


@dataclass(frozen=True)
class LoadedPrompt:
    """Versioned Markdown prompt loaded from disk."""

    key: str
    version: str
    system_prompt: str
    task_prompt: str


@lru_cache(maxsize=1)
def _load_shared_system_prompt() -> str:
    path = PROMPTS_DIR / "shared_system.md"
    if not path.is_file():
        raise FileNotFoundError(f"Missing shared system prompt: {path}")
    return path.read_text(encoding="utf-8").strip()


@lru_cache(maxsize=16)
def get_prompt(key: str) -> LoadedPrompt:
    """Load a versioned Markdown prompt by key (TAT, WAT, SRT, SDT, CROSS_TEST, CRITICAL_REVIEW, REPORT_GENERATION)."""
    normalized = key.upper()
    if normalized not in PROMPT_FILES:
        raise ValueError(f"Unknown prompt key '{key}'")

    filename, version = PROMPT_FILES[normalized]
    path = PROMPTS_DIR / filename
    if not path.is_file():
        raise FileNotFoundError(f"Missing prompt file: {path}")

    return LoadedPrompt(
        key=normalized,
        version=version,
        system_prompt=_load_shared_system_prompt(),
        task_prompt=path.read_text(encoding="utf-8").strip(),
    )
