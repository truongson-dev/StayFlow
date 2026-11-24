"""Remote frontend evidence is bound to its producer; broken transport alone retries."""
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("frontend_remote", ROOT / "infrastructure/ci/runner/frontend.py")
remote = importlib.util.module_from_spec(spec)
spec.loader.exec_module(remote)
worker_spec = importlib.util.spec_from_file_location("frontend_worker", ROOT / "infrastructure/ci/runner/frontend-worker.py")
worker = importlib.util.module_from_spec(worker_spec)
worker_spec.loader.exec_module(worker)


SERVER = "http://100.95.210.7:3000"


class FrontendRemoteTest(unittest.TestCase):
    def run_worker(self, directory, lane, apps):
        root = Path(directory)
        work = root / 'lease'
        work.mkdir()
        config = root / 'frontend-tools.json'
        config.write_text(json.dumps({
            'tools': str(root / 'tools'), 'cache': str(root / 'cache'),
            'imageConfigs': {'android-image': 'sha256:' + 'b' * 64},
        }))
        sha = 'a' * 40
        commands = []

        def launch(command, **_):
            commands.append(command)
            if command[:3] == ['git', '-C', str(work / 'repo')] and command[3] == 'checkout':
                target = work / 'repo/frontend/tooling/ci/config.json'
                target.parent.mkdir(parents=True)
                target.write_text(json.dumps({'androidImage': 'android-image', 'playwrightImage': 'browser-image'}))
            child = Mock(returncode=0)
            child.poll.return_value = 0
            return child

        def run(command, **_):
            commands.append(command)
            if command[:3] == ['docker', 'image', 'inspect']:
                raise subprocess.CalledProcessError(1, command)
            return Mock(returncode=0)

        def output(command, **_):
            return sha if command[0] == 'git' else 'container-id'

        request = {'identity': {'CI_SOURCE_SHA': sha}, 'environment': {
            'APPS': json.dumps(apps), 'MODE': 'check', 'SUITE': 'smoke',
        }}
        with patch.object(worker, 'ROOT', root), \
                patch.object(worker.subprocess, 'Popen', side_effect=launch), \
                patch.object(worker.subprocess, 'run', side_effect=run), \
                patch.object(worker.subprocess, 'check_output', side_effect=output):
            return worker.run(work, 'frontend-' + lane, lane, request, SERVER + '/PhucBruh/stayflow.git',
                              root / 'tools', root / 'cache'), commands

    def test_console_lanes_run_without_the_unselected_android_image(self):
        for lane in ['checks', 'e2e']:
            with self.subTest(lane=lane), tempfile.TemporaryDirectory() as directory:
                code, commands = self.run_worker(directory, lane, ['console'])
                self.assertEqual(code, 0)
                self.assertFalse(any(command[:3] == ['docker', 'image', 'inspect'] for command in commands))
                self.assertTrue(any('tooling/ci/remote-entry.mjs' in command for command in commands))

    def test_setup_failure_after_checkout_is_packaged_as_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(subprocess.CalledProcessError):
                self.run_worker(directory, 'e2e', ['mobile'])
            work = Path(directory) / 'lease'
            result = json.loads((work / 'frontend-e2e.json').read_text())
            self.assertEqual(result['code'], 1)
            with patch.object(remote, 'ROOT', Path(directory) / 'evidence'):
                self.assertEqual(remote.unpack(work / 'frontend-e2e.tar.gz', result['identity'], 'lease', 'frontend-e2e')['code'], 1)

    def archive(self, directory, result, files=None):
        target = Path(directory) / "result.tar.gz"
        with tarfile.open(target, "w:gz") as bundle:
            for name, value in {"remote-result.json": result, **(files or {})}.items():
                data = value if isinstance(value, bytes) else json.dumps(value).encode()
                member = tarfile.TarInfo(name)
                member.size = len(data)
                bundle.addfile(member, io.BytesIO(data))
        return target

    def test_failed_tests_remain_failed_without_success_reports(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)):
            result = {"identity": {"sha": "a"}, "lease": "b", "phase": "frontend-checks", "code": 1}
            archive = self.archive(directory, result)
            self.assertEqual(remote.unpack(archive, {"sha": "a"}, "b", "frontend-checks")["code"], 1)

    def test_success_requires_every_check_and_actual_tests(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)):
            result = {"identity": {}, "lease": "b", "phase": "frontend-checks", "code": 0}
            files = {"frontend/test-results/ci/remote-stages.json": {
                name: {"outcome": "success"} for name in
                ["install", "format", "quality", "types", "portfolio", "unit", "dependencies"]},
                "frontend/test-results/ci/unit.json": {"numTotalTests": 3, "numFailedTests": 0, "numPendingTests": 0}}
            self.assertEqual(remote.unpack(self.archive(directory, result, files), {}, "b", "frontend-checks")["code"], 0)
            files["frontend/test-results/ci/unit.json"]["numPendingTests"] = 1
            with self.assertRaises(ValueError):
                remote.unpack(self.archive(directory, result, files), {}, "b", "frontend-checks")
            del files["frontend/test-results/ci/remote-stages.json"]["quality"]
            with self.assertRaises(ValueError):
                remote.unpack(self.archive(directory, result, files), {}, "b", "frontend-checks")

    def test_wrong_source_and_traversal_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)):
            result = {"identity": {}, "lease": "b", "phase": "frontend-e2e", "code": 1}
            with self.assertRaises(ValueError):
                remote.unpack(self.archive(directory, result), {"sha": "different"}, "b", "frontend-e2e")
            with self.assertRaises(ValueError):
                remote.unpack(self.archive(directory, result, {"frontend/test-results/ci/../../escape": {}}), {}, "b", "frontend-e2e")

    def test_three_connect_failures_fallback_without_launch(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)), \
                patch.dict(os.environ, {"RUNNER_TEMP": directory, "CI_REMOTE_KEY": "dummy", "CI_REMOTE_KNOWN_HOSTS": "dummy", "CI_REMOTE_HOST": "worker", "CI_REF": "refs/heads/test",
                                        "CI_SERVER_URL": SERVER}), \
                patch.object(remote.transport, "enabled", return_value=True), patch.object(remote.transport, "disconnect"), \
                patch.object(remote.subprocess, "run", side_effect=remote.subprocess.TimeoutExpired("ssh", 10)) as run, \
                patch.object(remote.subprocess, "Popen") as launch:
            self.assertEqual(remote.main("checks"), 0)
            self.assertEqual(run.call_count, 6)  # Three connects and three bounded cleanup attempts.
            launch.assert_not_called()

    def test_completed_failure_is_not_retried(self):
        child = Mock()
        child.poll.return_value = 1
        child.wait.return_value = 1
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)), \
                patch.dict(os.environ, {"RUNNER_TEMP": directory, "CI_REMOTE_KEY": "dummy", "CI_REMOTE_KNOWN_HOSTS": "dummy", "CI_REMOTE_HOST": "worker", "CI_REF": "refs/heads/test",
                                        "CI_SERVER_URL": SERVER}), \
                patch.object(remote.transport, "enabled", return_value=True), patch.object(remote.transport, "disconnect"), \
                patch.object(remote.subprocess, "run"), patch.object(remote.subprocess, "Popen", return_value=child) as launch, \
                patch.object(remote, "unpack", return_value={"code": 1, "seconds": 1, "hostname": "test"}):
            self.assertEqual(remote.main("checks"), 1)
            self.assertEqual(launch.call_count, 1)
            self.assertIn("none", launch.call_args.args[0])

    def test_the_staging_apk_lane_is_gone_from_the_coordinator_and_the_worker(self):
        # QA installs the staging Android app from Google Play internal; only checks and E2E lease the worker.
        self.assertEqual(set(remote.DEADLINES), {"checks", "e2e"})
        self.assertEqual(set(worker.LIMITS), {"frontend-checks", "frontend-e2e"})
        with self.assertRaisesRegex(ValueError, "Unknown frontend lane"):
            remote.main("apk")
        self.assertFalse(hasattr(worker, "build_apk"))

    def test_a_frontend_lease_takes_no_build_secrets(self):
        identity = {"CI_SOURCE_SHA": "a" * 40}
        for secrets in ({"GOOGLE_SERVICES_JSON_BASE64": "e30="}, {"OTHER": "x"}):
            with self.subTest(secrets=sorted(secrets)), tempfile.TemporaryDirectory() as directory:
                request = {"identity": identity, "environment": {"APPS": '["pwa"]'}, "build_secrets": secrets}
                with self.assertRaisesRegex(ValueError, "build secrets"):
                    worker.run(Path(directory) / "w", "frontend-checks", "checks", request, f"{SERVER}/PhucBruh/stayflow.git",
                               Path(directory), Path(directory))

    def coordinate(self, lane, extra_env=None, run=None, popen=None):
        """Run the coordinator for one lane against a worker double; return the exit code of the lane."""
        with tempfile.TemporaryDirectory() as directory, patch.object(remote, "ROOT", Path(directory)), \
                patch.dict(os.environ, {"RUNNER_TEMP": directory, "CI_REMOTE_KEY": "dummy", "CI_REMOTE_HOST": "worker",
                                        "CI_REMOTE_KNOWN_HOSTS": "dummy", "CI_REF": "refs/heads/test",
                                        "CI_SERVER_URL": SERVER, "MODE": "check", **(extra_env or {})}), \
                patch.object(remote.transport, "enabled", return_value=True), patch.object(remote.transport, "disconnect"), \
                patch.object(remote.subprocess, "run", **(run or {})), \
                patch.object(remote.subprocess, "Popen", **(popen or {})), \
                patch.object(remote, "unpack", return_value={"code": 1, "seconds": 1, "hostname": "test"}):
            return remote.main(lane)

    def test_the_test_server_reaches_gitea_and_the_device_directly_without_reverse_forwards(self):
        for lane in ["checks", "e2e"]:
            with self.subTest(lane=lane):
                issued = []

                def run(command, **_):
                    issued.append(command)
                    raise remote.subprocess.TimeoutExpired("ssh", 10)

                self.assertEqual(self.coordinate(lane, run={"side_effect": run}), 0)
                self.assertEqual(len(issued), 6)  # Three connections and three bounded cleanup attempts.
                for command in issued:
                    self.assertFalse({"-R", "-L"} & set(command), command)
                    self.assertNotIn("ExitOnForwardFailure=yes", command)
                masters = [command for command in issued if "-M" in command]
                self.assertEqual(len(masters), 3)
                self.assertTrue(all(command[-4:] == ["-M", "-f", "-N", "worker"] for command in masters))

    def test_the_probe_names_the_phase_and_the_gitea_server_of_the_job(self):
        for lane in ["checks", "e2e"]:
            with self.subTest(lane=lane):
                issued = []

                def run(command, **_):
                    issued.append(command[-1])
                    if command[-1].startswith("probe"):
                        raise remote.subprocess.TimeoutExpired("ssh", 10)
                    return Mock(returncode=0)

                self.assertEqual(self.coordinate(lane, run={"side_effect": run}), 0)
                self.assertEqual({call for call in issued if call.startswith("probe")}, {f"probe frontend-{lane} {SERVER}"})

    def test_the_run_request_carries_the_server_and_the_real_device_host(self):
        child = Mock()
        child.poll.return_value = 1
        child.wait.return_value = 1
        device = {"WAYDROID_HOST": "100.95.210.7", "WAYDROID_SSH_KEY": "dummy",
                  "WAYDROID_KNOWN_HOSTS": "100.95.210.7 ssh-ed25519 AAAA"}
        self.assertEqual(self.coordinate("e2e", device, popen={"return_value": child}), 1)
        request = json.loads(child.stdin.write.call_args_list[0].args[0])
        self.assertEqual(request["server"], SERVER)
        self.assertEqual(request["device"], device)

    def test_the_srv_device_fallback_is_reached_on_its_own_host_not_through_a_forward(self):
        source = (ROOT / "infrastructure/ci/runner/frontend-worker.py").read_text()
        for gone in ["WAYDROID_SSH_PORT", "WAYDROID_HOST_KEY_ALIAS", "127.0.0.1", "18034"]:
            self.assertNotIn(gone, source)
