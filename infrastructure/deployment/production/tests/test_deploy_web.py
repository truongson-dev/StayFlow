"""CD Web host script against a stub docker: env digests swap, backup, no-op and rollback."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "deploy-web.sh"
PWA = "registry.test/phucbruh/stayflow-pwa@sha256:" + "b" * 64
CONSOLE = "registry.test/phucbruh/stayflow-console@sha256:" + "c" * 64
DOCKER = """#!/usr/bin/env bash
echo "$*" >> "$DOCKER_LOG"
if [[ $* == *" up "* && -n ${FAIL_UP:-} ]] && grep -q "$FAIL_UP" "${3}"; then exit 1; fi
exit 0
"""


class DeployWebTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "bin").mkdir()
        (self.root / "bin/docker").write_text(DOCKER)
        (self.root / "bin/docker").chmod(0o755)
        self.env_file = self.root / "deployment.production.env"
        self.env_file.write_text("BACKEND_IMAGE=backend@sha256:" + "a" * 64 + "\nPWA_IMAGE=old-pwa\nCONSOLE_IMAGE=old-console\n")
        (self.root / "compose.yml").write_text("services: {}\n")
        self.log = self.root / "docker.log"

    def run_script(self, *args, **extra):
        env = {"PATH": f"{self.root / 'bin'}:{os.environ['PATH']}", "DOCKER_LOG": str(self.log),
               "STAYFLOW_PRODUCTION_ENV": str(self.env_file), "STAYFLOW_PRODUCTION_COMPOSE": str(self.root / "compose.yml"),
               "STAYFLOW_BACKUP_DIR": str(self.root / "backups"), "DOCKER_CONFIG": str(self.root / "auth"), **extra}
        return subprocess.run(["bash", str(SCRIPT), *args], env=env, capture_output=True, text=True)

    def calls(self):
        return self.log.read_text().splitlines() if self.log.exists() else []

    def test_swaps_only_the_web_digests_and_recreates_only_pwa_and_console(self):
        result = self.run_script(PWA, CONSOLE)
        self.assertEqual(result.returncode, 0, result.stderr)
        text = self.env_file.read_text()
        self.assertIn(f"PWA_IMAGE={PWA}\n", text)
        self.assertIn(f"CONSOLE_IMAGE={CONSOLE}\n", text)
        self.assertIn("BACKEND_IMAGE=backend@sha256:", text)
        self.assertEqual(self.env_file.stat().st_mode & 0o777, 0o600)
        (backup,) = (self.root / "backups").iterdir()
        self.assertIn("PWA_IMAGE=old-pwa", (backup / "deployment.production.env").read_text())
        up = [line for line in self.calls() if " up " in line]
        self.assertEqual(len(up), 1)
        self.assertTrue(up[0].endswith("up -d --no-deps --pull never --wait --wait-timeout 240 pwa console"))
        self.assertEqual(sum(line.startswith("pull") for line in self.calls()), 2)

    def test_already_deployed_is_a_no_op(self):
        self.run_script(PWA, CONSOLE)
        self.log.unlink()
        result = self.run_script(PWA, CONSOLE)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls(), [])

    def test_unhealthy_containers_restore_the_previous_env(self):
        result = self.run_script(PWA, CONSOLE, FAIL_UP=PWA)
        self.assertEqual(result.returncode, 1)
        self.assertIn("PWA_IMAGE=old-pwa", self.env_file.read_text())
        self.assertEqual(sum(" up " in line for line in self.calls()), 2)

    def test_mutable_or_swapped_references_are_refused_before_docker(self):
        for args in ((PWA.split("@")[0] + ":latest", CONSOLE), (CONSOLE, PWA), (PWA,)):
            with self.subTest(args=args):
                self.assertNotEqual(self.run_script(*args).returncode, 0)
        self.assertEqual(self.calls(), [])
        self.assertIn("PWA_IMAGE=old-pwa", self.env_file.read_text())


if __name__ == "__main__":
    unittest.main()
