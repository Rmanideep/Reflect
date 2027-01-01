"""Recover near-verbatim quotes so reports keep evidence instead of dropping it."""

from __future__ import annotations

import re


_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def _fold(text: str) -> str:
    return _NON_ALNUM.sub(" ", text.lower()).strip()


def quote_exists_in_response(quoted_text: str, response_text: str) -> bool:
    """Verify that the cited quote appears verbatim (whitespace-normalised) in response_text."""
    normalized_quote = " ".join(quoted_text.split()).lower()
    normalized_response = " ".join(response_text.split()).lower()
    if not normalized_quote:
        return False
    return normalized_quote in normalized_response


def recover_quote(quoted_text: str, response_text: str) -> str | None:
    """Return a span from the candidate response that matches the cited quote.

    Exact matches win. Otherwise punctuation-insensitive and high token-overlap
    windows are recovered so a small OCR or punctuation slip does not drop evidence.
    """
    quote = " ".join((quoted_text or "").split())
    response = " ".join((response_text or "").split())
    if not quote or not response:
        return None
    if quote.lower() in response.lower():
        start = response.lower().index(quote.lower())
        return response[start : start + len(quote)]

    folded_quote = _fold(quote)
    folded_response = _fold(response)
    if folded_quote and folded_quote in folded_response:
        recovered = _span_for_folded_match(response, folded_quote)
        if recovered:
            return recovered

    quote_tokens = folded_quote.split()
    response_tokens = folded_response.split()
    if len(quote_tokens) < 3 or not response_tokens:
        return None

    window = min(len(response_tokens), max(len(quote_tokens) + 2, len(quote_tokens)))
    best_score = 0.0
    best_span: tuple[int, int] | None = None
    quote_set = set(quote_tokens)
    for start in range(0, max(1, len(response_tokens) - window + 1)):
        chunk = response_tokens[start : start + window]
        overlap = len(quote_set.intersection(chunk))
        score = overlap / max(1, len(quote_set))
        if score > best_score:
            best_score = score
            best_span = (start, start + len(chunk))
    if best_score < 0.75 or best_span is None:
        return None
    original_tokens = response.split()
    start, end = best_span
    if end > len(original_tokens):
        return None
    return " ".join(original_tokens[start:end])


def _span_for_folded_match(response: str, folded_quote: str) -> str | None:
    tokens = response.split()
    folded_tokens = [_fold(token) for token in tokens]
    quote_tokens = folded_quote.split()
    if not quote_tokens:
        return None
    needle = " ".join(quote_tokens)
    for start in range(len(tokens)):
        assembled: list[str] = []
        for end in range(start, len(tokens)):
            piece = folded_tokens[end]
            if piece:
                assembled.append(piece)
            joined = " ".join(assembled)
            if joined == needle:
                return " ".join(tokens[start : end + 1])
            if len(joined) > len(needle) + 8:
                break
    return None
