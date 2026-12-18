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


def _clip(text: str, limit: int = 16) -> str:
    words = [part for part in (text or "").split() if part.strip()]
    if not words:
        return ""
    if len(words) <= limit:
        return " ".join(words)
    return " ".join(words[:limit]) + "..."


def _overlaps(advice: str, response: str) -> bool:
    words = [word.strip(".,;:\"'").lower() for word in response.split() if word.strip()]
    haystack = advice.lower()
    if len(words) < 4:
        phrase = " ".join(words)
        return bool(phrase) and phrase in haystack
    return any(" ".join(words[index:index + 4]) in haystack for index in range(len(words) - 3))


def _quote_hit(sentence: str, quoted: str) -> bool:
    left = " ".join(sentence.lower().split())
    right = " ".join((quoted or "").lower().split())
    if not left or not right:
        return False
    return right in left or left in right or _overlaps(left, right)


def paint_sentences(
    text: str,
    overall: str = "",
    quoted: str = "",
    test_type: str = "",
) -> list[tuple[str, str]]:
    """Mark an answer. A local avoidance phrase stays red. The model's quote can confirm the rest."""
    cleaned = (text or "").strip()
    overall_key = (overall or "").strip().lower()
    if str(test_type).upper() == "WAT":
        if not cleaned:
            return [("[Skipped]", "red")]
        mark = thought_mark(cleaned)
        if mark == "yellow" and overall_key in {"red", "needs_reflection"}:
            mark = "red"
        return [(cleaned, mark)]
    if not cleaned:
        return [("[Skipped]", "red")]
    parts = [part.strip() for part in re.split(r"(?<=[.!?])\s+", cleaned) if part.strip()]
    if not parts:
        parts = [cleaned]
    painted: list[tuple[str, str]] = []
    for sentence in parts:
        mark = sentence_mark(sentence)
        if mark != "red" and _quote_hit(sentence, quoted):
            if overall_key in {"red", "needs_reflection"}:
                mark = "red"
            elif overall_key in {"green", "constructive"}:
                mark = "green"
        painted.append((sentence, mark))
    return painted


def advice_for_response(test: str, text: str, recommendation: str = "", color: str = "") -> str:
    """A rewrite note that quotes this answer. Empty when this answer does not need one."""
    test_key = (test or "").upper()
    cleaned = (text or "").strip()
    words = word_count(cleaned)
    minimum = LENGTH_MINIMUMS.get(test_key, 0)
    if test_key == "WAT":
        mark = thought_mark(cleaned)
        if color.lower() in {"red", "needs_reflection"} and mark == "yellow":
            mark = "red"
        needs = mark != "green"
    else:
        marks = [item[1] for item in paint_sentences(cleaned, color, "", test_key)] if cleaned else ["red"]
        too_short = bool(minimum) and words < minimum
        too_long = test_key == "TAT" and words > 150
        needs = (not cleaned) or "red" in marks or color.lower() in {"red", "yellow", "needs_reflection", "neutral"} or too_short or too_long
        if color.lower() in {"green", "constructive"} and cleaned and "red" not in marks and not too_short and not too_long:
            needs = False
    if not needs:
        return ""
    quoted = f'"{_clip(cleaned)}"' if cleaned else "nothing was written"
    rec = (recommendation or "").strip()
    if rec and _overlaps(rec, cleaned):
        return rec
    if rec:
        return f"On {quoted}: {rec}"
    if not cleaned:
        return f"This {test_key} item was left blank."
    issue = next((phrase for phrase in _WEAK_PHRASES + _NEGATIVE_THOUGHTS if phrase in cleaned.lower()), None)
    if issue:
        return f'On {quoted}: rewrite the part that says "{issue}" as the next step in this same situation.'
    if minimum and words < minimum:
        return f"On {quoted}: this is {words} words. Stay with this situation and write what you did next."
    if test_key == "TAT" and words > 150:
        return f"On {quoted}: this story is {words} words. Keep the same events and cut it to 150 words."
    return f"On {quoted}: write the next practical step in this same situation."


def wat_improvement(text: str, recommendation: str = "") -> str:
    """One practical rewrite note for a WAT thought that is not yet useful."""
    return advice_for_response("WAT", text, recommendation, thought_mark(text))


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
