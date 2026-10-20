"""The public policy must not hide a production API literal in Hermes storage."""
import importlib.util
import io
from pathlib import Path
import unittest

PATH = Path(__file__).resolve().parents[1] / "verify-test-apk.py"
SPEC = importlib.util.spec_from_file_location("verify_test_apk", PATH)
APK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(APK)


class TestApkUrlTests(unittest.TestCase):
    def test_fixture_and_exact_public_policy_are_allowed(self):
        APK.verify_strings([APK.FIXTURE_URL, APK.PRIVACY_URL])

    def test_every_exact_public_document_is_allowed(self):
        APK.verify_strings([APK.FIXTURE_URL, *APK.PUBLIC_URLS])

    def test_public_document_prefixes_and_extensions_are_rejected(self):
        for url in [APK.PRODUCTION_ORIGIN + "/landing-page", APK.PRODUCTION_ORIGIN + "/landing-page/huong-dan-su-dung",
                    *(public + "/api" for public in APK.PUBLIC_URLS)]:
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, "Production URL"):
                APK.verify_strings([APK.FIXTURE_URL, *APK.PUBLIC_URLS, url])

    def test_production_api_is_rejected_even_with_policy_present(self):
        for url in [APK.PRODUCTION_ORIGIN, APK.PRODUCTION_ORIGIN + "/api",
                    APK.PRIVACY_URL + "/api", APK.PRODUCTION_ORIGIN + "/other"]:
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, "Production URL"):
                APK.verify_strings([APK.FIXTURE_URL, APK.PRIVACY_URL, url])

    def test_missing_fixture_fails(self):
        with self.assertRaisesRegex(ValueError, "Missing fixture"):
            APK.verify_strings([APK.PRIVACY_URL])

    def test_hermes_overlapping_strings_are_checked_individually(self):
        dump = """  String count: 4
Global String Table:
s0[ASCII, 0..21]: http://127.0.0.1:18781
s1[ASCII, 22..41]: https://room.diid.vn
s2[ASCII, 22..73]: https://room.diid.vn/landing-page/chinh-sach-bao-mat
i3[ASCII, 74..78] #A689F65B: print

Function<global>:
"""
        strings = APK.read_string_table(iter(io.StringIO(dump)))
        with self.assertRaisesRegex(ValueError, "Production URL"):
            APK.verify_strings(strings)

    def test_missing_or_truncated_table_fails_closed(self):
        for dump in ["", "Global String Table:\n\n", "  String count: 2\nGlobal String Table:\ns0[ASCII, 0..1]: x\n\n"]:
            with self.subTest(dump=dump), self.assertRaises(ValueError):
                APK.read_string_table(iter(io.StringIO(dump)))


if __name__ == "__main__":
    unittest.main()
