"""Source-check aggregation and native-cache policy fail closed without external tools."""
import contextlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

CI = Path(__file__).resolve().parents[1]
ROOT = CI.parents[2]
sys.path.insert(0, str(CI))
from gate import SOURCE_CHECKS, validate_batch


class SourceCheckBatchTests(unittest.TestCase):
    def results(self):
        return {name: {"outcome": "success"} for name in SOURCE_CHECKS}

    def test_all_independent_checks_required(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(validate_batch(self.results()), self.results())
            for name in SOURCE_CHECKS:
                for outcome in ("failure", "cancelled", "skipped", "", None):
                    with self.subTest(name=name, outcome=outcome):
                        result = self.results()
                        result[name] = {"outcome": outcome, "conclusion": "success"}
                        with self.assertRaises(ValueError):
                            validate_batch(result)

    def test_missing_extra_and_malformed_results_rejected(self):
        samples = [None, [], {}, {**self.results(), "extra": {"outcome": "success"}}]
        for name in SOURCE_CHECKS:
            sample = self.results()
            del sample[name]
            samples.append(sample)
            samples.append({**self.results(), name: "success"})
        with contextlib.redirect_stdout(io.StringIO()):
            for sample in samples:
                with self.subTest(sample=sample), self.assertRaises(ValueError):
                    validate_batch(sample)

    def test_cli_records_every_outcome_even_when_gate_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            ci = root / "frontend/tooling/ci"
            ci.mkdir(parents=True)
            for name in ("gate.py", "policy.py"):
                shutil.copyfile(CI / name, ci / name)
            shutil.copytree(ROOT / "infrastructure/ci/lib", root / "infrastructure/ci/lib",
                            ignore=shutil.ignore_patterns("__pycache__"))
            result = self.results()
            result["format"] = {"outcome": "failure", "conclusion": "success"}
            run = subprocess.run([sys.executable, "-B", str(ci / "gate.py"), "batch"],
                                 env={**os.environ, "CHECK_RESULTS": json.dumps(result)},
                                 capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn("Source checks did not pass: format", run.stderr)
            report = root / "frontend/test-results/ci/check-outcomes.json"
            self.assertEqual(json.loads(report.read_text()), result)

    def test_single_install_and_independent_outcome_gate_are_wired(self):
        workflow = (ROOT / ".github/workflows/ci-frontend.yaml").read_text()
        checks = workflow.split("\n  checks:\n", 1)[1].split("\n  secrets:\n", 1)[0]
        self.assertNotIn("matrix.check", checks)
        self.assertEqual(checks.count("check.mjs install"), 1)
        self.assertEqual(checks.count("continue-on-error: true"), len(SOURCE_CHECKS))
        for name in SOURCE_CHECKS:
            self.assertIn(f"id: {name}\n      if: always() && steps.packages.outcome == 'success'", checks)
            self.assertIn("${{ steps." + name + ".outcome }}", checks)
        self.assertIn("check.mjs portfolio && node frontend/tooling/ci/check.mjs unit", checks)
        self.assertIn("run: python3 frontend/tooling/ci/gate.py batch", checks)

    def test_cpu_heavy_lanes_wait_without_suppressing_failure_diagnostics(self):
        workflow = (ROOT / ".github/workflows/ci-frontend.yaml").read_text()
        for name, dependencies in (("sast", "[plan, checks]"), ("e2e", "[plan, checks, sast]")):
            job = workflow.split(f"\n  {name}:\n", 1)[1].split("\n    steps:\n", 1)[0]
            self.assertIn(f"needs: {dependencies}", job)
            # A failed predecessor must still allow the next lane to collect its own evidence.
            self.assertIn("if: always() && needs.plan.result == 'success' && needs.plan.outputs.checks == 'true'", job)

    def test_native_snapshot_is_content_keyed_and_only_saved_after_success(self):
        workflow = (ROOT / ".github/workflows/ci-frontend.yaml").read_text()
        keys = [line.strip() for line in workflow.splitlines() if "key: frontend-android-gradle" in line]
        self.assertEqual(len(keys), 2)
        self.assertEqual(keys[0], keys[1])
        self.assertNotIn("cache-day", keys[0])
        for path in ("pnpm-lock.yaml", "app.config.ts", "plugins/**", "build-test-apk.mjs", "mobile.sh", "config.json"):
            self.assertIn(path, keys[0])
        save = workflow.split("name: Preserve Android compiler and dependency cache", 1)[1].split("    - name:", 1)[0]
        self.assertIn("steps.journeys.outcome == 'success'", save)
        self.assertIn("steps.android-cache.outputs.cache-hit != 'true'", save)
        self.assertIn("frontend/.ci-gradle/caches", save)
        self.assertNotIn("~/.gradle", save)


if __name__ == "__main__":
    unittest.main()
