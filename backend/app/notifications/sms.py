"""Send Indian SMS OTPs through 2Factor, with a development fallback."""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.parse
import urllib.request

from app.core.config import get_settings
from app.core.identity import sms_destination

logger = logging.getLogger(__name__)


def twofactor_otp_url(api_key: str, phone_e164: str, code: str, template: str | None) -> str:
    """Build the 2Factor manual OTP URL, including a DLT template when one is set."""
    destination = sms_destination(phone_e164)
    url = (
        "https://2factor.in/API/V1/"
        f"{urllib.parse.quote(api_key, safe='')}/SMS/"
        f"{urllib.parse.quote(destination, safe='')}/"
        f"{urllib.parse.quote(code, safe='')}"
    )
    template_name = (template or "").strip()
    if template_name:
        url += f"/{urllib.parse.quote(template_name, safe='')}"
    return url


def send_phone_otp(phone_e164: str, code: str) -> bool:
    """Deliver a 6-digit OTP. Production fails closed when 2Factor is not configured."""
    settings = get_settings()
    api_key = (settings.twofactor_api_key or "").strip()
    if not api_key:
        if settings.environment == "production":
            logger.warning("TWOFACTOR_API_KEY is not set; refusing to send a free-report OTP.")
            return False
        logger.info("2Factor is not configured; development OTP for %s is available to the caller.", phone_e164)
        return False

    url = twofactor_otp_url(api_key, phone_e164, code, settings.twofactor_otp_template)
    request = urllib.request.Request(url, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            payload = json.loads(response.read().decode("utf-8") or "{}")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning("2Factor OTP send failed for %s: %s", phone_e164, exc)
        return False

    if str(payload.get("Status", "")).lower() == "success":
        logger.info("Sent free-report OTP to %s", phone_e164)
        return True
    logger.warning("2Factor declined OTP send for %s: %s", phone_e164, payload.get("Details"))
    return False
