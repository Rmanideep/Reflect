from email.message import EmailMessage
from html import escape
import json
import logging
import smtplib
import urllib.request

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Render's free plan cannot open Gmail's mail ports. Production mail is handed
# to the website over HTTPS, and the website sends it.
_MAIL_BRIDGE_URL = "https://www.reflectssb.in/inbox/deliver"


def _app_password(raw: str | None) -> str:
    """Google shows the app password in groups of four. The spaces are not part of it."""
    return "".join((raw or "").split())


def _transmit(
    *,
    to: str,
    subject: str,
    text: str,
    html: str | None = None,
    reply_to: str | None = None,
) -> bool:
    settings = get_settings()

    # Primary path: Resend HTTPS API (works on Render Free and avoids blocked SMTP ports).
    if settings.resend_api_key:
        sender = settings.resend_from or settings.smtp_from or "Reflect <noreply@reflectssb.in>"
        payload: dict[str, object] = {
            "from": sender,
            "to": [to],
            "subject": subject,
            "text": text,
        }
        if html:
            payload["html"] = html
        if reply_to:
            payload["reply_to"] = reply_to
        request = urllib.request.Request(
            "https://api.resend.com/emails",
            data=json.dumps(payload).encode(),
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
                "User-Agent": "ReflectSSB/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read().decode() or "{}")
            if data.get("id"):
                return True
            logger.warning("Resend declined a message to %s: %s", to, data)
        except Exception as exc:  # pragma: no cover - network dependency
            logger.warning("Resend email failed for %s: %s", to, exc)
        return False

    password = _app_password(settings.smtp_password)
    sender = settings.smtp_from or settings.smtp_user
    if not settings.smtp_host or not sender or not settings.smtp_user or not password:
        return False

    if settings.environment == "production":
        if not settings.mail_bridge_token:
            logger.warning("MAIL_BRIDGE_TOKEN is not set; cannot send mail to %s", to)
            return False
        payload = {
            "to": to,
            "subject": subject,
            "text": text,
            "html": html,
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
                "X-Reflect-Mail": settings.mail_bridge_token,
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
        if html:
            message.add_alternative(html, subtype="html")
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=8) as server:
            server.starttls()
            server.login(settings.smtp_user, password)
            server.send_message(message)
        return True
    except Exception as exc:  # pragma: no cover - external SMTP network dependency
        logger.warning("SMTP send failed for %s: %s", to, exc)
        return False


def _mail_configured(settings) -> bool:
    """True when either Resend HTTPS API or SMTP credentials are configured."""
    return bool(settings.resend_api_key or (settings.smtp_host and settings.smtp_from))


def send_report_ready_email(recipient_email: str, report_id: str) -> bool:
    """Send an email notification when an evaluation report is ready, if mail is configured."""
    settings = get_settings()
    if not _mail_configured(settings):
        logger.info(
            "Mail provider not configured; skipping email notification to %s for report %s.",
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
        f"{settings.frontend_url}/reports/{report_id}/analysis"
        if settings.frontend_url
        else f"http://localhost:3000/reports/{report_id}/analysis"
    )
    sent = _transmit(
        to=recipient_email,
        subject="Your Reflect SSB Evaluation Report is Ready",
        text=(
            "Hello,\n\n"
            "Your Reflect psychological evaluation is ready. Open your analysis to see the key "
            "takeaways and your OLQ profile, and download the full report from there.\n\n"
            f"View your analysis: {report_link}\n\n"
            "— Reflect Team"
        ),
    )
    if sent:
        logger.info("Sent report-ready email to %s for report %s", recipient_email, report_id)
    return sent


def _reset_code_html(code: str) -> str:
    safe = escape(code)
    return f"""<!DOCTYPE html>
<html>
<body style="margin:0;background:#f3f4f2;padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:24px;">
          <tr>
            <td style="padding:36px 32px 32px;">
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1;color:#1c1c1e;">Reflect</p>
              <p style="margin:28px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:16px;line-height:1.55;color:#1c1c1e;">Use this code to choose a new password. It expires in 15 minutes.</p>
              <p style="margin:28px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:36px;font-weight:700;letter-spacing:0.2em;text-align:center;color:#1f3522;">{safe}</p>
              <p style="margin:24px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;line-height:1.6;color:#6b6b6f;">If you didn't ask for this, you can ignore the email. Your password will stay the same.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def send_password_reset_email(recipient_email: str, code: str) -> bool:
    """Send a 6-digit password reset code via Resend or SMTP."""
    settings = get_settings()
    if not _mail_configured(settings):
        logger.info("Mail provider not configured; skipping reset code email to %s.", recipient_email)
        return False

    sent = _transmit(
        to=recipient_email,
        subject="Your Reflect password reset code",
        text=(
            "Use this code to choose a new password. It expires in 15 minutes.\n\n"
            f"{code}\n\n"
            "If you didn't ask for this, you can ignore the email. Your password will stay the same.\n\n"
            "Reflect"
        ),
        html=_reset_code_html(code),
    )
    if sent:
        logger.info("Sent password reset email to %s", recipient_email)
    return sent


def send_email_verification_email(recipient_email: str, code: str) -> bool:
    """Send a 6-digit account verification code via Resend or SMTP."""
    settings = get_settings()
    if not _mail_configured(settings):
        logger.info(
            "Mail provider not configured; skipping verification email to %s.",
            recipient_email,
        )
        return False

    sent = _transmit(
        to=recipient_email,
        subject="Verify your Reflect email",
        text=(
            "Use this code to verify your Reflect account. It expires in 15 minutes.\n\n"
            f"{code}\n\n"
            "If you didn't create this account, you can ignore the email.\n\n"
            "Reflect"
        ),
        html=_reset_code_html(code).replace(
            "Use this code to choose a new password. It expires in 15 minutes.",
            "Use this code to verify your Reflect account. It expires in 15 minutes.",
        ).replace(
            "If you didn't ask for this, you can ignore the email. Your password will stay the same.",
            "If you didn't create this account, you can ignore the email.",
        ),
    )
    if sent:
        logger.info("Sent verification email to %s", recipient_email)
    return sent


def send_feedback_email(
    sender_name: str,
    sender_email: str,
    category: str,
    message: str,
) -> bool:
    """Send user feedback/suggestions to the configured admin email."""
    settings = get_settings()
    admin_email = settings.smtp_from or settings.smtp_user or settings.resend_from
    if not (admin_email and (settings.resend_api_key or settings.smtp_host)):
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
