"""Email and Indian mobile helpers used by signup, login, and free-report checks."""

from __future__ import annotations

import hashlib
import re

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.models.identity import User

_GMAIL_DOMAINS = {"gmail.com", "googlemail.com"}
_INDIAN_MOBILE = re.compile(r"^[6-9]\d{9}$")


def normalize_email(email: str) -> str:
    """Lowercase an address and collapse Gmail dots, plus-tags, and googlemail.com."""
    cleaned = (email or "").strip().lower()
    local, separator, domain = cleaned.partition("@")
    if not separator or not local or not domain:
        return cleaned
    if domain in _GMAIL_DOMAINS:
        local = local.split("+", 1)[0].replace(".", "")
        domain = "gmail.com"
    return f"{local}@{domain}"


def find_user_by_email(db: Session, email: str) -> User | None:
    """Find an account by the typed address or its Gmail-canonical form."""
    raw = (email or "").strip().lower()
    canonical = normalize_email(email)
    user = db.scalar(
        select(User).where(
            or_(
                User.email == raw,
                User.email == canonical,
                User.email_canonical == canonical,
            )
        )
    )
    if user is not None:
        return user
    if not canonical.endswith("@gmail.com"):
        return None
    candidates = db.scalars(
        select(User).where(
            or_(User.email.like("%@gmail.com"), User.email.like("%@googlemail.com"))
        )
    )
    for candidate in candidates:
        if normalize_email(candidate.email) == canonical:
            return candidate
    return None


def normalize_indian_mobile(raw: str) -> str:
    """Return +91XXXXXXXXXX for a valid Indian mobile number."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]
    elif digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    if not _INDIAN_MOBILE.fullmatch(digits):
        raise ValueError("Enter a valid 10-digit Indian mobile number.")
    return f"+91{digits}"


def sms_destination(phone_e164: str) -> str:
    """2Factor expects the Indian number as 91XXXXXXXXXX."""
    return phone_e164.removeprefix("+")


def hash_one_time_code(code: str) -> str:
    """Hash a short-lived email or SMS code with the app secret."""
    secret = get_settings().secret_key
    return hashlib.sha256(f"{secret}:{code.strip()}".encode("utf-8")).hexdigest()
