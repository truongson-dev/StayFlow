"""Dependency gate preserves test scope, fresh inputs and scanner failures."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]


class DependencyScanTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.root = Path(self.scratch.name)
        (self.root / "backend/ci").mkdir(parents=True)
        shutil.copy2(ROOT / "backend/ci/scan.sh", self.root / "backend/ci/scan.sh")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.log = self.root / "calls.jsonl"
        self.program(self.root / "backend/mvnw", '''
import json, os, pathlib, sys
with open(os.environ['CALL_LOG'], 'a') as log:
    log.write(json.dumps(['maven', *sys.argv[1:]]) + '\\n')
status = int(os.environ.get('MAVEN_STATUS', '0'))
if status:
    sys.exit(status)
if os.environ.get('EMPTY_DEPENDENCIES') != 'true':
    target = pathlib.Path('backend/target/dependency-scan/junit/junit/4.13.2')
    target.mkdir(parents=True)
    (target / 'junit-4.13.2.jar').write_bytes(b'test-scope fixture')
''')
        self.program(self.bin / "trivy", '''
import json, os, sys
with open(os.environ['CALL_LOG'], 'a') as log:
    log.write(json.dumps(['trivy', *sys.argv[1:]]) + '\\n')
sys.exit(int(os.environ.get('SCANNER_STATUS', '0')))
''')

    def program(self, path, body):
        path.write_text("#!/usr/bin/env python3\n" + body)
        path.chmod(0o755)

    def run_scan(self, mode="dependencies", **env):
        return subprocess.run(["bash", "backend/ci/scan.sh", mode], cwd=self.root,
                              env={**os.environ, "PATH": str(self.bin) + os.pathsep + os.environ["PATH"],
                                   "RUNNER_TEMP": str(self.root / "runner"), "CALL_LOG": str(self.log), **env},
                              capture_output=True, text=True)

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def test_resolves_all_scopes_and_transitives_before_binary_scan(self):
        stale = self.root / "backend/target/dependency-scan/stale.jar"
        stale.parent.mkdir(parents=True)
        stale.touch()
        result = self.run_scan()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(stale.exists())
        maven, trivy = self.calls()
        self.assertIn("-DincludeScope=test", maven)
        self.assertIn("-DexcludeTransitive=false", maven)
        self.assertIn("-Dmdep.useRepositoryLayout=true", maven)
        self.assertEqual(trivy[1], "rootfs")
        self.assertEqual(trivy[-1], "backend/target/dependency-scan")
        for flag, value in (("--severity", "HIGH,CRITICAL"), ("--exit-code", "1"),
                            ("--scanners", "vuln"), ("--pkg-types", "library")):
            self.assertEqual(trivy[trivy.index(flag) + 1], value)
        self.assertIn("--list-all-pkgs", trivy)
        self.assertNotIn("--ignore-unfixed", trivy)
        self.assertNotIn("--skip-db-update", trivy)

    def test_resolution_failure_blocks_without_scanning_stale_inputs(self):
        result = self.run_scan(MAVEN_STATUS="23")
        self.assertEqual(result.returncode, 23)
        self.assertEqual(len(self.calls()), 1)

    def test_empty_dependency_set_blocks(self):
        result = self.run_scan(EMPTY_DEPENDENCIES="true")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No resolved dependency JARs", result.stderr)
        self.assertEqual(len(self.calls()), 1)

    def test_findings_and_scanner_errors_remain_blocking_without_retry(self):
        for status in ("1", "2"):
            with self.subTest(status=status):
                self.log.unlink(missing_ok=True)
                result = self.run_scan(SCANNER_STATUS=status)
                self.assertEqual(result.returncode, int(status))
                self.assertEqual(len(self.calls()), 2)

    def test_refresh_updates_both_databases_and_propagates_errors(self):
        self.assertEqual(self.run_scan("dependencies-update").returncode, 0)
        calls = self.calls()
        self.assertEqual(len(calls), 2)
        self.assertIn("--download-db-only", calls[0])
        self.assertIn("--download-java-db-only", calls[1])
        self.log.unlink()
        self.assertEqual(self.run_scan("dependencies-update", SCANNER_STATUS="2").returncode, 2)
        self.assertEqual(len(self.calls()), 1)

    def test_refresh_and_all_backend_consumers_share_four_hour_generation(self):
        keys = []
        for workflow in ("ci-backend.yaml", "ci-advisory-cache.yaml"):
            doc = yaml.safe_load((ROOT / ".github/workflows" / workflow).read_text())
            for job in doc["jobs"].values():
                for step in job["steps"]:
                    key = step.get("with", {}).get("key", "")
                    if key.startswith("backend-trivy-"):
                        self.assertIn(".outputs.window", key)
                        keys.append(key.split("-${{ steps.")[0])
        self.assertGreaterEqual(len(keys), 7)
        self.assertEqual(len(set(keys)), 1)
        dependencies = yaml.safe_load((ROOT / ".github/workflows/ci-backend.yaml").read_text())["jobs"]["dependencies"]
        self.assertTrue(any(s.get("with", {}).get("tools") == "trivy" for s in dependencies["steps"]))


if __name__ == "__main__":
    unittest.main()
