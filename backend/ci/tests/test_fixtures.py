import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fixtures import LEASE_LABEL, OWNER_LABEL, remove_fixture, scope_label

OBJ = {"Id": "a" * 64, "Config": {"Labels": {"io.stayflow.ci.owner": "owner"}},
       "State": {"Running": True}, "Mounts": [{"Type": "volume", "Name": "test-volume"}]}


def result(code=0, output="", error=""):
    return subprocess.CompletedProcess([], code, output, error)


def present():
    return result(output=json.dumps([OBJ]))


def gone(kind="container"):
    return result(1, error=f"Error response from daemon: No such {kind}: fixture")


class FixtureCleanupTest(unittest.TestCase):
    @patch("fixtures.subprocess.run")
    def test_stop_remove_and_verify_volume(self, run):
        run.side_effect = [present(), result(), result(), gone(), gone("volume")]
        outcome = remove_fixture("fixture", "owner")
        self.assertEqual(outcome["volumes_removed"], 1)
        self.assertEqual([c.args[0][1] for c in run.call_args_list],
                         ["container", "stop", "rm", "container", "volume"])

    @patch("fixtures.time.sleep")
    @patch("fixtures.subprocess.run")
    def test_timed_out_remove_waits_without_duplicate_removal(self, run, sleep):
        run.side_effect = [present(), result(), subprocess.TimeoutExpired("docker rm", 120),
                           present(), gone(), gone("volume")]
        outcome = remove_fixture("fixture", "owner")
        self.assertEqual(sum(c.args[0][1] == "rm" for c in run.call_args_list), 1)
        self.assertTrue(outcome["diagnostics"])
        sleep.assert_called_once()

    @patch("fixtures.subprocess.run")
    def test_absent_container_is_idempotent(self, run):
        run.return_value = gone()
        self.assertTrue(remove_fixture("fixture", "owner")["absent"])
        self.assertEqual(run.call_count, 1)

    @patch("fixtures.subprocess.run")
    def test_daemon_failure_is_not_absence(self, run):
        run.return_value = result(1, error="connect unix /docker.sock: No such file or directory")
        with self.assertRaises(RuntimeError):
            remove_fixture("fixture", "owner")

    @patch("fixtures.subprocess.run")
    def test_foreign_owner_is_never_removed(self, run):
        run.return_value = present()
        with self.assertRaises(ValueError):
            remove_fixture("fixture", "another-job")
        self.assertEqual(run.call_count, 1)

    @patch("fixtures.subprocess.run")
    def test_worker_fixture_is_matched_by_its_lease_and_not_by_an_owner(self, run):
        leased = {**OBJ, "Config": {"Labels": {LEASE_LABEL: "lease"}}}
        run.side_effect = [result(output=json.dumps([leased])), result(), result(), gone(), gone("volume")]
        self.assertEqual(remove_fixture("fixture", "lease", label=LEASE_LABEL)["volumes_removed"], 1)
        run.reset_mock(side_effect=True)
        run.return_value = result(output=json.dumps([leased]))
        for owner, label in (("lease", OWNER_LABEL), ("another-lease", LEASE_LABEL)):
            with self.assertRaises(ValueError):
                remove_fixture("fixture", owner, label=label)
        self.assertEqual({c.args[0][1] for c in run.call_args_list}, {"container"})

    def test_each_mode_labels_its_fixtures_with_one_scope(self):
        self.assertEqual(scope_label(False), OWNER_LABEL)
        self.assertEqual(scope_label(True), LEASE_LABEL)

    @patch("fixtures.subprocess.run")
    def test_leftover_volume_failure_fails_cleanup(self, run):
        run.side_effect = [present(), result(), result(), gone(),
                           result(output='[{"Name":"test-volume"}]'),
                           result(1, error="volume is in use")]
        with self.assertRaises(RuntimeError):
            remove_fixture("fixture", "owner")

    @patch("fixtures.subprocess.run")
    def test_permanent_removal_failure_is_bounded(self, run):
        now = [0.0]
        def advance(seconds):
            now[0] += seconds
        run.side_effect = lambda *a, **k: present() if a[0][1] == "container" else result(1, error="busy")
        with patch("fixtures.time.monotonic", side_effect=lambda: now[0]), \
                patch("fixtures.time.sleep", side_effect=advance):
            with self.assertRaises(TimeoutError):
                remove_fixture("fixture", "owner", budget=3)


if __name__ == "__main__":
    unittest.main()
