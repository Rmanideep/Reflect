"""Colour marks for report highlights.

TAT, SRT, and SDT are read sentence by sentence for action.
WAT is one spontaneous thought about the cue word, not a story and not a definition.
"""

from __future__ import annotations

import re

# TAT 100-150 words. WAT more than 4. SRT more than 9.
# SDT is a short self-description; under 20 words is too thin to call okay.
LENGTH_MINIMUMS: dict[str, int] = {
    "TAT": 100,
    "WAT": 5,
    "SRT": 10,
    "SDT": 20,
}

_WEAK_PHRASES = (
    "hesitat",
    "afraid",
    "felt unsure",
    "said nothing",
    "walked away",
    "walked back",
    "lost confidence",
    "lost his temper",
    "lost my temper",
    "waited for someone",
    "huge applause",
    "one hand",
    "gave up",
    "he ran away",
    "i ran away",
    "she ran away",
    "flew over",
    "i cannot",
    "i can't",
    "cannot face",
)

_ACTION_WORDS = (
    " told ",
    " called ",
    " stayed ",
    " asked ",
    " moved ",
    " checked ",
    " wrote ",
    " woke ",
    " kept ",
    " sent ",
    " pulled ",
    " placed ",
    " opened ",
    " finished ",
    " split ",
    " warned ",
    " organised ",
    " organized ",
    " set ",
    " gave ",
    " took ",
    " stopped ",
    " tied ",
    " carried ",
    " helped ",
)

# A WAT thought is the candidate's first idea about the word.
_NEGATIVE_THOUGHTS = (
    "useless",
    "hopeless",
    "i hate",
    "i am weak",
    "nothing i can",
    "should be left",
    "blame",
    "cannot do",
    "can't do",
)
_DEFINITION_MARKERS = (
    " means ",
    " is defined ",
    " is a ",
    " is the ",
    " refers to ",
)
_POSITIVE_THOUGHTS = (
    " helped ",
    " finished ",
    " admitted ",
    " stayed ",
    " corrected ",
    " carried ",
    " joined ",
    " decided ",
    " returned ",
    " checked ",
    " kept ",
    " told ",
    " sat with ",
    " owned ",
    " spoke honestly ",
    " broke the ",
)


def word_count(text: str) -> int:
    return len([part for part in (text or "").split() if part.strip()])


def sentence_mark(sentence: str) -> str:
    """Judge one TAT, SRT, or SDT sentence on its own."""
    low = f" {(sentence or '').lower()} "
    if not sentence.strip() or sentence.strip() == "[Skipped]":
        return "red"
    if any(phrase in sentence.lower() for phrase in _WEAK_PHRASES):
        return "red"
    if word_count(sentence) <= 3:
        return "yellow"
    if any(word in low for word in _ACTION_WORDS):
        return "green"
    return "yellow"


def thought_mark(text: str) -> str:
    """Judge a WAT line as a thought about the cue word.

    Green: a practical first thought, more than four words.
    Yellow: a definition, a bare echo, or a thought with no stance.
    Red: a blank, a blocked line, or a negative or avoidant thought.
    """
    cleaned = (text or "").strip()
    low = f" {cleaned.lower()} "
    if not cleaned or cleaned == "[Skipped]":
        return "red"
    if any(phrase in low for phrase in _NEGATIVE_THOUGHTS) or any(
        phrase in cleaned.lower() for phrase in _WEAK_PHRASES
    ):
        return "red"
    if word_count(cleaned) < LENGTH_MINIMUMS["WAT"]:
        return "yellow"
    if any(marker in low for marker in _DEFINITION_MARKERS) and not any(
        marker in low for marker in _POSITIVE_THOUGHTS
    ):
        return "yellow"
    if any(marker in low for marker in _POSITIVE_THOUGHTS) or any(
        word in low for word in _ACTION_WORDS
    ):
        return "green"
    return "yellow"


def paint_sentences(
    text: str,
    overall: str = "",
    quoted: str = "",
    test_type: str = "",
) -> list[tuple[str, str]]:
    """Mark an answer. WAT stays one thought. Other tests are marked sentence by sentence."""
    del overall, quoted
    cleaned = (text or "").strip()
    if str(test_type).upper() == "WAT":
        if not cleaned:
            return [("[Skipped]", "red")]
        return [(cleaned, thought_mark(cleaned))]
    if not cleaned:
        return [("[Skipped]", "red")]
    parts = [part.strip() for part in re.split(r"(?<=[.!?])\s+", cleaned) if part.strip()]
    if not parts:
        parts = [cleaned]
    return [(sentence, sentence_mark(sentence)) for sentence in parts]


def wat_improvement(text: str, recommendation: str = "") -> str:
    """One practical rewrite note for a WAT thought that is not yet useful."""
    mark = thought_mark(text)
    words = word_count(text)
    if words == 0:
        return (
            "A blank word reads as a blocked thought. Write the first practical sentence "
            "that word suggests, in more than four words."
        )
    if words < LENGTH_MINIMUMS["WAT"]:
        return "Keep it to one sentence, and use more than four words so the thought is complete."
    if mark == "red":
        return recommendation or (
            "Keep the same word. Write what you would do next, not the fear, the blame, or the outburst."
        )
    if mark == "yellow":
        return recommendation or (
            "Do not define the word. Write the first practical thought it raises."
        )
    return ""


def length_summary(highlights: list[dict]) -> list[list[str]]:
    """Four rows at most: how many answers in each test meet the length, and how many are short."""
    totals = {test: [0, 0] for test in ("TAT", "WAT", "SRT", "SDT")}
    present: set[str] = set()
    for item in highlights:
        test = str(item.get("test_type") or "").upper()
        if test not in totals:
            continue
        present.add(test)
        count = word_count(str(item.get("response_text") or ""))
        if count >= LENGTH_MINIMUMS[test]:
            totals[test][0] += 1
        else:
            totals[test][1] += 1
    return [[test, str(totals[test][0]), str(totals[test][1])] for test in ("TAT", "WAT", "SRT", "SDT") if test in present]
