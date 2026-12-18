import json
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.notifications.sms import send_phone_otp, twofactor_otp_url


class TwoFactorUrlTest(unittest.TestCase):
    def test_manual_otp_url_uses_indian_destination(self) -> None:
        url = twofactor_otp_url("test-key", "+919876543210", "123456", None)
        self.assertEqual(url, "https://2factor.in/API/V1/test-key/SMS/919876543210/123456")

    def test_manual_otp_url_appends_dlt_template(self) -> None:
        url = twofactor_otp_url("test-key", "+919876543210", "123456", "REFLECTOTP")
        self.assertEqual(
            url,
            "https://2factor.in/API/V1/test-key/SMS/919876543210/123456/REFLECTOTP",
        )


class TwoFactorSendTest(unittest.TestCase):
    def test_send_posts_to_2factor_and_accepts_success(self) -> None:
        settings = SimpleNamespace(
            environment="production",
            twofactor_api_key="test-key",
            twofactor_otp_template="REFLECTOTP",
        )
        response = MagicMock()
        response.read.return_value = json.dumps({"Status": "Success", "Details": "session"}).encode()
        response.__enter__.return_value = response
        response.__exit__.return_value = False

        with (
            patch("app.notifications.sms.get_settings", return_value=settings),
            patch("urllib.request.urlopen", return_value=response) as urlopen,
        ):
            sent = send_phone_otp("+919876543210", "123456")

        self.assertTrue(sent)
        request = urlopen.call_args.args[0]
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(
            request.full_url,
            "https://2factor.in/API/V1/test-key/SMS/919876543210/123456/REFLECTOTP",
        )

    def test_production_without_key_fails_closed(self) -> None:
        settings = SimpleNamespace(
            environment="production",
            twofactor_api_key=None,
            twofactor_otp_template=None,
        )
        with patch("app.notifications.sms.get_settings", return_value=settings):
            self.assertFalse(send_phone_otp("+919876543210", "123456"))
