"""Transport failures must never disguise a completed failing test suite."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

CI = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CI))
spec = importlib.util.spec_from_file_location("remote_ci", CI / "remote.py")
remote = importlib.util.module_from_spec(spec)
spec.loader.exec_module(remote)


class RemotePolicyTest(unittest.TestCase):
    def test_only_explicit_manual_or_same_repository_develop_pr_can_offload(self):
        base = {"CI_REMOTE_ENABLED": "true", "CI_EVENT": "workflow_dispatch", "CI_REF": "refs/heads/perf/test"}
        for change, expected in [({}, True), ({"CI_EVENT": "pull_request"}, False),
                                 ({"CI_REF": "refs/heads/release/v1"}, False),
                                 ({"CI_REMOTE_ENABLED": "false"}, False)]:
            with patch.dict(os.environ, base | change, clear=True):
                self.assertEqual(remote.enabled(), expected)

        pr = base | {"CI_EVENT": "pull_request", "CI_BASE_REF": "develop",
                     "CI_REPOSITORY": "PhucBruh/stayflow", "CI_HEAD_REPOSITORY": "PhucBruh/stayflow",
                     "CI_HEAD_REF": "perf/test"}
        for change, expected in [({}, True), ({"CI_HEAD_REPOSITORY": "fork/stayflow"}, False),
                                 ({"CI_BASE_REF": "release/v1"}, False), ({"CI_HEAD_REF": ""}, False)]:
            with patch.dict(os.environ, pr | change, clear=True):
                self.assertEqual(remote.enabled(), expected)

    def test_three_transport_failures_return_fallback(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.object(remote, "connect", side_effect=ConnectionError) as connect, \
                patch.object(remote, "disconnect"):
            self.assertIsNone(remote.attempt("compile"))
            self.assertEqual(connect.call_count, 3)
            state = json.loads((Path(directory) / "state.json").read_text())
            self.assertFalse(state["remote"])
            self.assertEqual(len(state["leases"]), 3)
            self.assertFalse(state.get("launched"))

    def test_cleanup_does_not_recontact_a_worker_that_never_started(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.object(remote, "disconnect"), patch.object(remote.subprocess, "run") as run:
            (Path(directory) / "state.json").write_text(json.dumps({"lease": "a" * 32, "remote": False}))
            self.assertEqual(remote.cleanup(), 0)
            run.assert_not_called()

    def test_failed_test_is_not_retried_or_fallback(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.object(remote, "connect") as connect, patch.object(remote, "run_remote", return_value=1), \
                patch.object(remote, "fetch", return_value={"code": 1, "seconds": 1, "hostname": "worker"}):
            self.assertEqual(remote.attempt("compile"), 1)
            self.assertEqual(connect.call_count, 1)

    def test_lost_connection_recovers_next_attempt(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.object(remote, "connect"), patch.object(remote, "disconnect"), \
                patch.object(remote, "run_remote", side_effect=[255, 0]) as run, \
                patch.object(remote, "fetch", return_value={"code": 0, "seconds": 1, "hostname": "worker"}):
            self.assertEqual(remote.attempt("compile"), 0)
            self.assertEqual(run.call_count, 2)

    def test_evidence_mismatch_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.object(remote, "connect"), patch.object(remote, "run_remote", return_value=0), \
                patch.object(remote, "fetch", side_effect=ValueError("wrong source")):
            with self.assertRaises(ValueError):
                remote.attempt("compile")

    def test_broken_pipe_cleanup_preserves_transport_failure(self):
        child = Mock()
        child.poll.return_value = 255
        child.wait.return_value = 255
        child.stdin.close.side_effect = BrokenPipeError
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.dict(os.environ, {"CI_REF": "refs/heads/perf/test", "CI_REMOTE_HOST": "worker",
                                        "CI_SERVER_URL": "http://100.95.210.7:3000"}), \
                patch.object(remote.subprocess, "Popen", return_value=child):
            self.assertEqual(remote.run_remote("a" * 32, "compile"), 255)

    def test_the_test_server_reaches_gitea_directly_so_no_reverse_forward_is_opened(self):
        server = "http://100.95.210.7:3000"
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.dict(os.environ, {"CI_REMOTE_HOST": "worker", "CI_SERVER_URL": server}), \
                patch.object(remote.subprocess, "run") as run:
            run.return_value.returncode = 1  # No control master yet, so one is started.
            remote.connect()
        commands = [call.args[0] for call in run.call_args_list]
        self.assertEqual(len(commands), 3)
        for command in commands:
            self.assertFalse({"-R", "-L"} & set(command), command)
            self.assertNotIn("ExitOnForwardFailure=yes", command)
        self.assertEqual(commands[1][-4:], ["-M", "-f", "-N", "worker"])
        self.assertEqual(commands[2][-2:], ["worker", f"probe - {server}"])

    def test_the_run_request_names_the_gitea_server_of_the_job(self):
        child = Mock()
        child.poll.side_effect = [None, 0, 0]
        child.wait.return_value = 0
        server = "http://100.95.210.7:3000"
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "STATE", Path(directory)), \
                patch.dict(os.environ, {"CI_REF": "refs/heads/perf/test", "CI_REMOTE_HOST": "worker",
                                        "CI_SERVER_URL": server, "CI_REPOSITORY": "PhucBruh/stayflow"}), \
                patch.object(remote.time, "sleep"), patch.object(remote.subprocess, "Popen", return_value=child):
            self.assertEqual(remote.run_remote("a" * 32, "compile"), 0)
        request = json.loads(child.stdin.write.call_args_list[0].args[0])
        self.assertEqual(request["server"], server)
        self.assertEqual(request["identity"]["CI_REPOSITORY"], "PhucBruh/stayflow")


if __name__ == "__main__":
    unittest.main()
