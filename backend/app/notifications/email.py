from email.message import EmailMessage
import json
import logging
import smtplib
import urllib.request

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Render's free plan cannot open Gmail's mail ports. Production mail is handed
# to the website over HTTPS, and the website sends it.
_MAIL_BRIDGE_URL = "https://www.reflectssb.in/inbox/deliver"
_MAIL_BRIDGE_TOKEN = "zNn8RZiMM9CVxe1zzyO4z2WJvQEUHod-"


def _app_password(raw: str | None) -> str:
    """Google shows the app password in groups of four. The spaces are not part of it."""
    return "".join((raw or "").split())


def _transmit(
    *,
    to: str,
    subject: str,
    text: str,
    reply_to: str | None = None,
) -> bool:
    settings = get_settings()
    password = _app_password(settings.smtp_password)
    sender = settings.smtp_from or settings.smtp_user
    if not settings.smtp_host or not sender or not settings.smtp_user or not password:
        return False

    if settings.environment == "production":
        payload = {
            "to": to,
            "subject": subject,
            "text": text,
            "reply_to": reply_to,
            "host": settings.smtp_host,
            "port": settings.smtp_port,
            "user": settings.smtp_user,
            "password": password,
            "from": sender,
        }
        request = urllib.request.Request(
            _MAIL_BRIDGE_URL,
            data=json.dumps(payload).encode(),
            headers={
                "Content-Type": "application/json",
                "X-Reflect-Mail": _MAIL_BRIDGE_TOKEN,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read().decode() or "{}")
            if data.get("sent"):
                return True
            logger.warning("Mail bridge declined a message to %s", to)
        except Exception as exc:  # pragma: no cover - network dependency
            logger.warning("Mail bridge failed for %s: %s", to, exc)
        return False

    try:
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = sender
        message["To"] = to
        if reply_to:
            message["Reply-To"] = reply_to
        message.set_content(text)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=8) as server:
            server.starttls()
            server.login(settings.smtp_user, password)
            server.send_message(message)
        return True
    except Exception as exc:  # pragma: no cover - external SMTP network dependency
        logger.warning("SMTP send failed for %s: %s", to, exc)
        return False


def send_report_ready_email(recipient_email: str, report_id: str) -> bool:
    """Send an email notification when an evaluation report is ready, if SMTP is configured."""
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from:
        logger.info(
            "SMTP not configured; skipping email notification to %s for report %s.",
            recipient_email,
            report_id,
        )
        return False

    if settings.environment == "production" and not settings.frontend_url:
        logger.warning(
            "FRONTEND_URL is not set; skipping report-ready email so it cannot link to localhost.",
        )
        return False

    report_link = (
        f"{settings.frontend_url}/reports/{report_id}"
        if settings.frontend_url
        else f"http://localhost:3000/reports/{report_id}"
    )
    sent = _transmit(
        to=recipient_email,
        subject="Your Reflect SSB Evaluation Report is Ready",
        text=(
            "Hello,\n\n"
            "Your Reflect Psychological Evaluation Report (including your color-coded Answer Booklet "
            "and recurring OLQ breakdown) is now ready.\n\n"
            f"View your report: {report_link}\n\n"
            "— Reflect Team"
        ),
    )
    if sent:
        logger.info("Sent report-ready email to %s for report %s", recipient_email, report_id)
    return sent


def send_password_reset_email(recipient_email: str, code: str) -> bool:
    """Send a 6-digit password reset code, if SMTP is configured."""
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from:
        logger.info("SMTP not configured; skipping reset code email to %s.", recipient_email)
        return False

    sent = _transmit(
        to=recipient_email,
        subject="Reflect Password Reset Code",
        text=(
            "Hello,\n\n"
            f"Your 6-digit Reflect password reset code is: {code}\n\n"
            "This code expires in 15 minutes. If you did not request a password reset, you can ignore this email.\n\n"
            "— Reflect Team"
        ),
    )
    if sent:
        logger.info("Sent password reset email to %s", recipient_email)
    return sent


def send_feedback_email(
    sender_name: str,
    sender_email: str,
    category: str,
    message: str,
) -> bool:
    """Send user feedback/suggestions to the admin email configured in SMTP_FROM/SMTP_USER."""
    settings = get_settings()
    admin_email = settings.smtp_from or settings.smtp_user
    if not settings.smtp_host or not admin_email:
        logger.info(
            "Feedback from %s (%s) [%s]: %s",
            sender_name,
            sender_email,
            category,
            message,
        )
        return False

    sent = _transmit(
        to=admin_email,
        subject=f"Reflect Feedback ({category}) — {sender_name}",
        text=(
            f"From: {sender_name} <{sender_email}>\n"
            f"Category: {category}\n\n"
            f"{message}\n"
        ),
        reply_to=sender_email,
    )
    if sent:
        logger.info("Sent feedback email from %s to %s", sender_email, admin_email)
    return sent
