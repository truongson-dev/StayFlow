"""Fixtures of the dedicated worker belong to its lease; srv fixtures belong to the job container."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import verify

LEASE = "a" * 32
JOB = "b" * 64


class FixtureLabelTests(unittest.TestCase):
    def start_suite(self, owner, host_fixtures):
        calls = []
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(verify, "docker", side_effect=lambda *a: calls.append(a) or "127.0.0.1:40000"), \
                patch.object(verify, "command", return_value=0), \
                patch.object(verify.subprocess, "run") as probe, \
                patch.object(verify.shutil, "copy2"), patch.object(Path, "symlink_to"):
            probe.return_value.returncode = 0
            verify.containers.clear()
            verify.suite("integration-1", "integration", "1/2", 15430, owner, Path(directory), host_fixtures)
        return calls

    def labels(self, calls):
        return [call[i + 1] for call in calls for i, part in enumerate(call) if part == "--label"]

    def test_worker_fixtures_carry_the_lease_and_no_owner(self):
        labels = self.labels(self.start_suite(LEASE, True))
        self.assertIn(f"io.stayflow.ci.remote={LEASE}", labels)
        self.assertFalse([label for label in labels if label.startswith("io.stayflow.ci.owner=")])
        # Container and volume are both findable by the lease alone.
        self.assertEqual(labels.count(f"io.stayflow.ci.remote={LEASE}"), 2)

    def test_srv_fixtures_keep_the_job_container_as_owner(self):
        labels = self.labels(self.start_suite(JOB, False))
        self.assertEqual(labels.count(f"io.stayflow.ci.owner={JOB}"), 2)
        self.assertFalse([label for label in labels if label.startswith("io.stayflow.ci.remote=")])

    def test_worker_mode_takes_only_the_lease_from_the_host_script(self):
        with patch.dict(verify.os.environ, {"CI_WORKER_LEASE": LEASE, "HOSTNAME": "job"}):
            self.assertEqual(verify.fixture_owner(True), LEASE)
        for lease in (None, "", "not-a-lease", JOB):
            environment = {} if lease is None else {"CI_WORKER_LEASE": lease}
            with patch.dict(verify.os.environ, environment, clear=True), self.assertRaises(ValueError):
                verify.fixture_owner(True)

    def test_srv_mode_takes_the_job_container_id(self):
        with patch.dict(verify.os.environ, {"HOSTNAME": "job"}), patch.object(verify, "docker", return_value=JOB) as docker:
            self.assertEqual(verify.fixture_owner(False), JOB)
        docker.assert_called_once_with("inspect", "--format", "{{.Id}}", "job")
        with patch.dict(verify.os.environ, {"HOSTNAME": "job"}), patch.object(verify, "docker", return_value=LEASE), \
                self.assertRaises(ValueError):
            verify.fixture_owner(False)


if __name__ == "__main__":
    unittest.main()
