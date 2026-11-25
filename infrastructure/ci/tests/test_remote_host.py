"""The recovery sweeper may remove only old, unlocked, private lease directories."""
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[3] / "infrastructure/ci/runner/remote-host.py"


class WorkerCleanupTest(unittest.TestCase):
    def test_sweep_preserves_cache_active_new_and_external_directories(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            spec = importlib.util.spec_from_file_location("remote_worker_host", SCRIPT)
            worker = importlib.util.module_from_spec(spec)
            with patch.object(Path, "home", return_value=base):
                spec.loader.exec_module(worker)
            remove = patch.object(worker.subprocess, "run")
            remove.start()
            self.addCleanup(remove.stop)
            old, active, new = [worker.ROOT / (letter * 32) for letter in "abc"]
            cache = worker.ROOT / "m2"
            outside = base / "external"
            for path in [old, active, new, cache, outside]:
                path.mkdir()
                (path / "lock").touch()
            link = worker.ROOT / ("d" * 32)
            link.symlink_to(outside, target_is_directory=True)
            for path in [old, active, cache]:
                os.utime(path, (time.time() - 7200,) * 2)
            with (active / "lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                worker.sweep_expired()
            self.assertFalse(old.exists())
            for path in [active, new, cache, outside, link]:
                self.assertTrue(path.exists(), path)

    def load_worker(self, base):
        spec = importlib.util.spec_from_file_location("remote_worker_host", SCRIPT)
        worker = importlib.util.module_from_spec(spec)
        with patch.object(Path, "home", return_value=base):
            spec.loader.exec_module(worker)
        return worker

    def test_a_killed_lease_gives_its_root_files_back_before_removal(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            lease = worker.ROOT / ("a" * 32)
            lease.mkdir()
            os.utime(lease, (time.time() - 7200,) * 2)
            with patch.object(worker.subprocess, "run") as run:
                run.return_value.stdout = ""
                worker.sweep_expired()
            self.assertFalse(lease.exists())
            commands = [call.args[0][1] for call in run.call_args_list]
            self.assertEqual(commands, ["start", "exec", "ps", "volume"])
            self.assertIn("chown", run.call_args_list[1].args[0])

    def test_a_dead_lease_loses_every_container_and_volume_labelled_with_it(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            lease = worker.ROOT / ("a" * 32)
            lease.mkdir()
            label = f"label=io.stayflow.ci.remote={'a' * 32}"
            listings = {("ps", "-aq", "--no-trunc", "--filter", label): "frontend backend-1 backend-2\n",
                        ("volume", "ls", "-q", "--filter", label): "backend-1-data\nbackend-2-data\n"}
            commands = []

            def docker(command, **_):
                args = tuple(command[1:])
                commands.append(args)
                return subprocess.CompletedProcess(command, 0, listings.get(args, ""), "")

            with patch.object(worker.subprocess, "run", side_effect=docker):
                worker.remove_lease(lease)
            self.assertFalse(lease.exists())
            self.assertEqual(commands[2:], [
                ("ps", "-aq", "--no-trunc", "--filter", label),
                ("rm", "--force", "--volumes", "frontend", "backend-1", "backend-2"),
                ("volume", "ls", "-q", "--filter", label),
                ("volume", "rm", "backend-1-data"), ("volume", "rm", "backend-2-data")])

    def test_a_lease_whose_objects_cannot_be_listed_is_kept_for_the_next_sweep(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            lease = worker.ROOT / ("a" * 32)
            lease.mkdir()
            os.utime(lease, (time.time() - 7200,) * 2)

            def docker(command, **_):
                if command[1] == "ps":
                    raise subprocess.CalledProcessError(1, command)
                return subprocess.CompletedProcess(command, 0, "", "")

            with patch.object(worker.subprocess, "run", side_effect=docker), patch("sys.stderr"):
                worker.sweep_expired()
            self.assertTrue(lease.exists())

    def test_clean_removes_leased_objects_before_the_lease_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            lease = "a" * 32
            order = []
            with patch.object(worker, "remove_leased_objects", side_effect=lambda name: order.append(name)), \
                    patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": f"clean {lease} verify"}):
                self.assertEqual(worker.main(), 0)
            self.assertEqual(order, [lease])
            self.assertFalse((worker.ROOT / lease).exists())

    def test_the_backend_phases_tell_verify_which_lease_owns_its_fixtures(self):
        self.assertIn("CI_WORKER_LEASE=lease", SCRIPT.read_text())

    def test_a_lease_that_cannot_be_removed_stops_neither_the_sweep_nor_the_probe(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            stuck, old = [worker.ROOT / (letter * 32) for letter in "ab"]
            for path in [stuck, old]:
                path.mkdir()
                os.utime(path, (time.time() - 7200,) * 2)
            removed = []

            def remove(work):
                if work == stuck:
                    raise PermissionError(13, "root-owned")
                removed.append(work)

            with patch.object(worker, "remove_lease", side_effect=remove), patch("sys.stderr"):
                worker.sweep_expired()
            self.assertEqual(removed, [old])
            with patch.object(worker.subprocess, "Popen") as sweep, patch.object(worker, "sweep_expired") as inline:
                worker.sweep_in_background()
            self.assertEqual(sweep.call_args.args[0][-1], "--sweep")
            inline.assert_not_called()

    def test_only_the_two_frontend_phases_are_accepted(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            self.assertEqual(set(worker.FRONTEND), {"frontend-e2e", "frontend-checks"})
            with patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": f"run {'a' * 32} frontend-unknown"}), \
                    self.assertRaises(ValueError):
                worker.main()

    def test_the_gitea_server_must_be_a_plain_tailnet_origin(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            for server, base in [("http://100.95.210.7:3000", "http://100.95.210.7:3000"),
                                 ("http://100.95.210.7:3000/", "http://100.95.210.7:3000"),
                                 ("https://100.64.0.1", "https://100.64.0.1"),
                                 ("http://100.127.255.254:3000", "http://100.127.255.254:3000"),
                                 ("http://srv.tail9e4dbb.ts.net", "http://srv.tail9e4dbb.ts.net"),
                                 ("https://SRV.tail9e4dbb.ts.net:8443", "https://SRV.tail9e4dbb.ts.net:8443")]:
                with self.subTest(server=server):
                    self.assertEqual(worker.gitea_base(server), base)
            for server in ["http://8.8.8.8:3000", "http://100.63.255.255:3000", "http://100.128.0.1:3000",
                           "http://127.0.0.1:3000", "http://localhost:3000", "http://192.168.1.10:3000",
                           "http://100.95.210.7:3000@evil.example", "http://user:pass@100.95.210.7:3000",
                           "http://user@100.95.210.7:3000", "http://100.95.210.7:3000/api",
                           "http://100.95.210.7:3000/?a=1", "http://100.95.210.7:3000#x",
                           "ftp://100.95.210.7:3000", "ssh://100.95.210.7", "file:///etc/passwd",
                           "http://100.95.210.7:0", "http://100.95.210.7:70000", "http://100.095.210.7:3000",
                           "http://100.95.210:3000", "http://.ts.net", "http://ts.net", "http://evil.ts.net.example.com",
                           "http://evil.example.com", "http://100.95.210.7:3000\n", "http://100.95.210.7:3000 x",
                           "", "100.95.210.7:3000", None, 3000]:
                with self.subTest(server=server), self.assertRaises(ValueError):
                    worker.gitea_base(server)

    def test_the_clone_url_joins_the_validated_server_and_the_identified_repository(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            identity = {"CI_REPOSITORY": "PhucBruh/stayflow"}
            self.assertEqual(worker.source_url({"identity": identity, "server": "http://100.95.210.7:3000"}),
                             "http://100.95.210.7:3000/PhucBruh/stayflow.git")
            for request in [{"identity": identity, "server": "http://8.8.8.8:3000"}, {"identity": identity},
                            {"identity": {}, "server": "http://100.95.210.7:3000"},
                            *({"identity": {"CI_REPOSITORY": name}, "server": "http://100.95.210.7:3000"}
                              for name in ["../x", "a/b/c", "a/..", "a b/c", "owner", "owner/repo.git/"])]:
                with self.subTest(request=request), self.assertRaises(ValueError):
                    worker.source_url(request)

    def probe(self, worker, command, **patches):
        with patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": command}), \
                patch.object(worker, "sweep_in_background") as sweep, \
                patch.object(worker.urllib.request, "urlopen", **patches) as urlopen, \
                patch.object(worker.subprocess, "run") as run:
            try:
                return worker.main(), sweep, urlopen, run
            except ValueError as error:
                return error, sweep, urlopen, run

    def test_a_probe_with_an_address_outside_the_tailnet_is_refused_before_any_connection(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            for command in ["probe - http://8.8.8.8:3000", "probe frontend-e2e http://127.0.0.1:3000",
                            "probe frontend-checks http://u@100.95.210.7:3000", "probe - http://100.95.210.7:3000/x",
                            "probe - ftp://100.95.210.7", "probe", "probe -", "probe http://100.95.210.7:3000",
                            "probe frontend-unknown http://100.95.210.7:3000",
                            "probe - http://100.95.210.7:3000 extra"]:
                with self.subTest(command=command):
                    result, sweep, urlopen, run = self.probe(worker, command)
                    self.assertIsInstance(result, ValueError)
                    sweep.assert_not_called()
                    urlopen.assert_not_called()
                    run.assert_not_called()

    def test_a_probe_fails_clearly_when_the_test_server_cannot_reach_gitea(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            for failure in [OSError("unreachable"), worker.http.client.RemoteDisconnected("closed")]:
                for command in ["probe - http://100.95.210.7:3000", "probe frontend-e2e http://100.95.210.7:3000"]:
                    with self.subTest(command=command, failure=type(failure).__name__):
                        result, _, urlopen, run = self.probe(worker, command, side_effect=failure)
                        self.assertIsInstance(result, ValueError)
                        self.assertIn("test-server cannot reach srv Gitea directly", str(result))
                        urlopen.assert_called_once_with("http://100.95.210.7:3000/api/v1/version", timeout=5)
                        run.assert_not_called()

    def test_a_probe_reaches_gitea_directly_and_then_checks_the_toolchain(self):
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            reply = Mock(status=200)
            reply.__enter__ = Mock(return_value=reply)
            reply.__exit__ = Mock(return_value=False)
            result, sweep, urlopen, run = self.probe(worker, "probe - http://100.95.210.7:3000/", return_value=reply)
            self.assertEqual(result, 0)
            sweep.assert_called_once_with()
            urlopen.assert_called_once_with("http://100.95.210.7:3000/api/v1/version", timeout=5)
            self.assertEqual([call.args[0][0] for call in run.call_args_list], ["git", "java", "docker"])
            # The frontend probe needs its provisioned toolchain as well.
            result, _, urlopen, _ = self.probe(worker, "probe frontend-e2e http://100.95.210.7:3000", return_value=reply)
            urlopen.assert_called_once_with("http://100.95.210.7:3000/api/v1/version", timeout=5)
            self.assertIsInstance(result, ValueError)
            self.assertIn("not provisioned", str(result))
            reply.status = 503
            result, *_ = self.probe(worker, "probe - http://100.95.210.7:3000", return_value=reply)
            self.assertIn("cannot reach srv Gitea", str(result))

    def lease(self, worker, phase, request):
        read, write = os.pipe()
        self.addCleanup(os.close, read)
        os.write(write, json.dumps(request).encode() + b"\n")
        os.close(write)
        stdin = Mock()
        stdin.fileno.return_value = read
        with patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": f"run {'a' * 32} {phase}"}), \
                patch.object(worker.sys, "stdin", stdin), patch("builtins.print"):
            return worker.main()

    def test_every_lease_fetches_its_source_from_the_server_srv_named(self):
        identity = {"CI_SOURCE_SHA": "b" * 40, "CI_REPOSITORY": "PhucBruh/stayflow"}
        request = {"identity": identity, "branch": "perf/test", "server": "http://100.95.210.7:3000"}
        expected = "http://100.95.210.7:3000/PhucBruh/stayflow.git"
        with tempfile.TemporaryDirectory() as directory:
            worker = self.load_worker(Path(directory))
            with patch.object(worker, "supervise", return_value=1) as supervise:
                self.assertEqual(self.lease(worker, "compile", request), 1)
            self.assertEqual(supervise.call_args_list[0].args[0][-2:], [expected, str(worker.ROOT / ("a" * 32) / "repo")])
            self.assertNotIn("127.0.0.1", " ".join(supervise.call_args_list[0].args[0]))
            execute = Mock(return_value=0)
            with patch("runpy.run_path", return_value={"execute": execute}):
                self.assertEqual(self.lease(worker, "frontend-checks", request), 0)
            self.assertEqual(execute.call_args.args[1:], ("frontend-checks", request, expected))

    def test_a_lease_naming_a_server_outside_the_tailnet_starts_nothing(self):
        identity = {"CI_SOURCE_SHA": "b" * 40, "CI_REPOSITORY": "PhucBruh/stayflow"}
        for phase in ["compile", "frontend-e2e"]:
            for server in ["http://8.8.8.8:3000", None]:
                with self.subTest(phase=phase, server=server), tempfile.TemporaryDirectory() as directory:
                    worker = self.load_worker(Path(directory))
                    request = {"identity": identity, "branch": "perf/test", "server": server}
                    with patch.object(worker, "supervise") as supervise, \
                            patch("runpy.run_path") as run_path, self.assertRaises(ValueError):
                        self.lease(worker, phase, request)
                    supervise.assert_not_called()
                    run_path.assert_not_called()

    def test_test_server_jvm_budgets_exceed_srv_without_widening_srv_cpu(self):
        import sys
        sys.path.insert(0, str(SCRIPT.parents[3] / "backend/ci"))
        import verify
        self.assertEqual(verify.JAVA_TEST_OPTIONS[False], "-Xmx2g -XX:ActiveProcessorCount=2")
        self.assertEqual(verify.JAVA_TEST_OPTIONS[True], "-Xmx3g -XX:ActiveProcessorCount=4")
        source = SCRIPT.read_text()
        self.assertIn('"-Xmx6g -XX:ActiveProcessorCount=16" if phase == "compile"', source)


if __name__ == "__main__":
    unittest.main()
