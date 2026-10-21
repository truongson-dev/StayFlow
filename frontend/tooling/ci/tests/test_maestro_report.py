"""Missing, truncated, skipped and unsafe device reports must never pass CI."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from defusedxml.common import DTDForbidden

spec = importlib.util.spec_from_file_location(
    "maestro_report", Path(__file__).resolve().parents[2] / "verification/mobile/verify-reports.py")
report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(report)


class MaestroReportTests(unittest.TestCase):
    def test_complete_suite_and_each_missing_flow(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for flow in report.FLOWS:
                (root / (flow + '.xml')).write_text('<testsuites><testsuite><testcase/></testsuite></testsuites>')
            self.assertEqual(report.verify(root), len(report.FLOWS))
            for flow in report.FLOWS:
                path = root / (flow + '.xml')
                original = path.read_text()
                path.unlink()
                with self.assertRaises(FileNotFoundError):
                    report.verify(root)
                path.write_text(original)

    def test_failures_skips_and_ambiguous_reports(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / (report.FLOWS[0] + '.xml')
            for body in ('', '<testcase/><testcase/>', '<testcase><failure/></testcase>',
                         '<testcase><error/></testcase>', '<testcase><skipped/></testcase>'):
                path.write_text('<testsuite>' + body + '</testsuite>')
                with self.subTest(body=body), self.assertRaises(ValueError):
                    report.verify(directory)
            path.write_text('<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><testsuite/>')
            with self.assertRaises(DTDForbidden):
                report.verify(directory)
