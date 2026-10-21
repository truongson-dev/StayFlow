"""The Android gate must reject empty, skipped, failed or incomplete JVM tests."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from defusedxml.common import DTDForbidden

spec = importlib.util.spec_from_file_location("android_report", Path(__file__).resolve().parents[1] / "android-report.py")
report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(report)

class AndroidReportTests(unittest.TestCase):
    def check_report(self, *, omit=None, outcome=""):
        with tempfile.TemporaryDirectory() as directory:
            cases = "".join(
                f'<testcase classname="com.diid.stayflow.VoiceAndroidTest" name="{name}">{outcome}</testcase>'
                for name in report.EXPECTED if name != omit)
            Path(directory, "TEST-voice.xml").write_text(f"<testsuite>{cases}</testsuite>")
            return report.verify(directory)

    def test_complete_suite_passes(self):
        self.assertEqual(self.check_report(), len(report.EXPECTED))

    def test_missing_case_fails(self):
        with self.assertRaises(ValueError):
            self.check_report(omit=next(iter(report.EXPECTED)))

    def test_failure_error_and_skips_fail(self):
        for tag in ("failure", "error", "skipped"):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.check_report(outcome=f"<{tag}/>")

    def test_dtd_and_external_entities_fail(self):
        for declaration in [
            '<!DOCTYPE testsuite [<!ENTITY content "expanded">]>',
            '<!DOCTYPE testsuite [<!ENTITY content SYSTEM "file:///etc/passwd">]>',
        ]:
            with self.subTest(declaration=declaration), tempfile.TemporaryDirectory() as directory:
                Path(directory, "TEST-voice.xml").write_text(declaration + "<testsuite>&content;</testsuite>")
                with self.assertRaises(DTDForbidden):
                    report.verify(directory)

    def test_non_utf8_reports_fail(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "TEST-voice.xml").write_bytes("<testsuite/>".encode("utf-16"))
            with self.assertRaises(UnicodeError):
                report.verify(directory)

    def test_missing_reports_fail(self):
        with tempfile.TemporaryDirectory() as directory, self.assertRaises(ValueError):
            report.verify(directory)

if __name__ == "__main__":
    unittest.main()
