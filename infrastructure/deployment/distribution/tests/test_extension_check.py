import contextlib
import io
import json
import os
from pathlib import Path
import sys
import unittest
import urllib.error
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_extension
import publish


class ChromeConnectionTests(unittest.TestCase):
    def setUp(self):
        self.item = "a" * 32
        self.name = f"publishers/publisher-id/items/{self.item}"
        self.env = {
            "CWS_PUBLISHER_ID": "publisher-id",
            "CWS_EXTENSION_ID": self.item,
            "CWS_SERVICE_ACCOUNT_JSON": json.dumps({
                "type": "service_account", "client_email": "test@example.invalid",
                "private_key": "private-test-value",
            }),
        }

    def test_read_only_request_and_whitelisted_report(self):
        response = {
            "name": self.name, "itemId": self.item, "private_field": "never-print",
            "publishedItemRevisionStatus": {
                "state": "PUBLISHED",
                "distributionChannels": [{"crxVersion": "0.1.9"}, {"crxVersion": "0.1.9"}],
            },
        }
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(check_extension, "google_token", return_value="secret-token"), \
                patch.object(check_extension, "http", return_value=response) as request:
            report = check_extension.check()
        # No request body means GET in the existing HTTP adapter; no upload endpoint.
        request.assert_called_once_with(
            f"https://chromewebstore.googleapis.com/v2/{self.name}:fetchStatus", "secret-token")
        self.assertEqual(report["published"], {"state": "PUBLISHED", "versions": ["0.1.9"]})
        self.assertEqual(report["submitted"], {"state": "not-reported", "versions": []})
        self.assertNotIn("never-print", json.dumps(report))
        self.assertNotIn("secret-token", json.dumps(report))

    def test_wrong_item_fails(self):
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(check_extension, "google_token", return_value="token"), \
                patch.object(check_extension, "http", return_value={"name": "wrong"}):
            with self.assertRaisesRegex(ValueError, "different item"):
                check_extension.check()

    def test_invalid_configuration_does_not_contact_google(self):
        for override in (
            {"CWS_PUBLISHER_ID": "../publisher"},
            {"CWS_EXTENSION_ID": "invalid"},
            {"CWS_SERVICE_ACCOUNT_JSON": "private-invalid-json"},
            {"CWS_SERVICE_ACCOUNT_JSON": "[]"},
            {"CWS_SERVICE_ACCOUNT_JSON": '{"type":"authorized_user"}'},
            {"CWS_SERVICE_ACCOUNT_JSON": '{"type":"service_account"}'},
        ):
            with self.subTest(override=override), \
                    patch.dict(os.environ, {**self.env, **override}, clear=True), \
                    patch.object(check_extension, "google_token") as token:
                with self.assertRaises(ValueError):
                    check_extension.check()
                token.assert_not_called()

    def test_failure_does_not_print_credentials_or_response(self):
        output, errors = io.StringIO(), io.StringIO()
        with patch.object(check_extension, "check", side_effect=RuntimeError("secret-body")), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            self.assertEqual(check_extension.main(), 1)
        self.assertEqual(output.getvalue(), "")
        self.assertNotIn("secret-body", errors.getvalue())
        self.assertIn("failed", errors.getvalue())

    def test_google_failure_distinguishes_authentication_from_listing(self):
        for phase in ("authentication", "listing-access"):
            error = publish.StoreApiError(403, "SERVICE_DISABLED")
            with self.subTest(phase=phase), patch.dict(os.environ, self.env, clear=True), \
                    patch.object(check_extension, "google_token",
                                 side_effect=error if phase == "authentication" else None,
                                 return_value="secret-token"), \
                    patch.object(check_extension, "http", side_effect=error), \
                    contextlib.redirect_stderr(io.StringIO()) as output:
                self.assertEqual(check_extension.main(), 1)
                self.assertIn("phase=" + phase, output.getvalue())
                self.assertIn("SERVICE_DISABLED", output.getvalue())
                self.assertNotIn("secret-token", output.getvalue())

    def test_http_error_only_reports_allowlisted_reason(self):
        for body, expected in (
            ({"error": {"message": "secret-response", "status": "PERMISSION_DENIED",
                        "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo",
                                     "reason": "SERVICE_DISABLED", "metadata": {"key": "secret"}}]}},
             "SERVICE_DISABLED"),
            ({"error": {"message": "secret-response", "status": "PERMISSION_DENIED"}},
             "PERMISSION_DENIED"),
            ({"error": {"message": "secret-response", "status": "secret-response",
                        "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo",
                                     "reason": "secret-response"}]}}, "UNSPECIFIED"),
            ({"error": "secret-response"}, "UNSPECIFIED"),
        ):
            response = urllib.error.HTTPError(
                "https://example.invalid", 403, "secret-response", {},
                io.BytesIO(json.dumps(body).encode()))
            with self.subTest(body=body), patch.object(publish.urllib.request, "build_opener") as opener:
                opener.return_value.open.side_effect = response
                with self.assertRaises(publish.StoreApiError) as caught:
                    publish.http("https://example.invalid")
                self.assertEqual(caught.exception.reason, expected)
                self.assertNotIn("secret", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
