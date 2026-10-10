"""Compile transport regression tests: no runner, real credentials or remote mutations."""
import copy
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
import warnings
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import compiled
import consume_compiled as consumer

ENV = {"CI_REPOSITORY": "owner/repo", "CI_SOURCE_SHA": "a" * 40,
       "CI_EVENT": "pull_request", "CI_REF": "refs/pull/5/head", "CI_BASE_REF": "develop",
       "CI_BACKEND_WAIT_SECONDS": "20", "CI_RUN_ID": "22", "CI_RUN_ATTEMPT": "1"}
RUN = {"id": 21, "run_attempt": 1, "path": "ci-backend.yaml@refs/pull/5/head",
       "head_sha": "a" * 40, "event": "pull_request", "status": "in_progress",
       "repository": {"full_name": "owner/repo", "private": False}, "pull_requests": [{"base": {"ref": "develop"}}]}
META = {"schema": 1, "repository": "owner/repo", "sha": "a" * 40, "run": "21", "attempt": "1",
        "event": "pull_request", "ref": "refs/pull/5/head", "base": "develop"}
JAR = b"packaged-application"


def archive(files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as output:
        for name, data in files.items():
            output.writestr(name, data)
    return buffer.getvalue()


class FakeApi:
    def __init__(self):
        self.run = copy.deepcopy(RUN)
        self.candidates = [self.run]
        self.plan = {"compile-plan.json": json.dumps(META | {"checks": True}).encode()}
        self.files = {"compiled.json": json.dumps(META | {"jar": "stayflow.jar", "jarSha256": hashlib.sha256(JAR).hexdigest()}).encode(),
                      "stayflow.jar": JAR}
        self.pending = 0
        self.downloads = 0

    def json(self, path):
        return {"workflow_runs": self.candidates} if path.startswith("/runs?") else self.run

    def artifact(self, run, name):
        if name == "backend-compile-plan":
            return self.plan
        self.downloads += 1
        return None if self.downloads <= self.pending else self.files


class ConsumerTests(unittest.TestCase):
    def setUp(self):
        self.api = FakeApi()
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.target = Path(self.temp.name) / "target"
        self.now = 0

    def wait(self, seconds):
        self.now += seconds

    def consume(self, env=None):
        return consumer.consume(self.api, env or ENV, self.target, lambda: self.now, self.wait)

    def test_pending_producer_is_waited_for_without_duplicate_compile(self):
        self.api.pending = 2
        self.assertEqual(self.consume(), 0)
        self.assertEqual(self.now, 20)
        self.assertEqual((self.target / "stayflow.jar").read_bytes(), JAR)

    def test_slow_producer_times_out_instead_of_fallback(self):
        self.api.pending = 100
        with self.assertRaisesRegex(ValueError, "Timed out"):
            self.consume()
        self.assertFalse(self.target.exists())

    def test_skipped_plan_allows_local_compilation(self):
        self.api.files = None
        self.api.plan = {"compile-plan.json": json.dumps(META | {"checks": False}).encode()}
        self.assertEqual(self.consume(), consumer.FALLBACK)
        self.assertEqual(self.api.downloads, 1)

    def test_dispatch_without_producer_allows_local_compilation(self):
        self.api.candidates = []
        self.assertEqual(self.consume(ENV | {"CI_EVENT": "workflow_dispatch"}), consumer.FALLBACK)

    def test_build_only_rerun_can_use_current_manifest_without_previous_plan(self):
        self.api.plan = None
        self.api.run["run_attempt"] = 2
        self.api.files["compiled.json"] = json.dumps(json.loads(self.api.files["compiled.json"]) | {"attempt": "2"}).encode()
        self.assertEqual(self.consume(), 0)

    def test_pr_without_producer_never_silently_compiles(self):
        self.api.candidates = []
        with self.assertRaisesRegex(ValueError, "Timed out"):
            self.consume()

    def test_failed_cancelled_or_completed_missing_artifact_fails_closed(self):
        for conclusion in ["failure", "cancelled", "timed_out"]:
            with self.subTest(conclusion=conclusion):
                self.api.run["conclusion"] = conclusion
                with self.assertRaisesRegex(ValueError, "failed or was cancelled"):
                    self.consume()
        self.api.run.update(conclusion="success", status="completed")
        self.api.files = None
        with self.assertRaisesRegex(ValueError, "missing"):
            self.consume()

    def test_manifest_identity_attempt_and_hash_mismatches_fail(self):
        original = self.api.files["compiled.json"]
        for field, value in [("sha", "b" * 40), ("run", "20"), ("attempt", "2"),
                             ("base", "main"), ("ref", "refs/pull/6/head"),
                             ("repository", "other/repo"), ("jarSha256", "bad")]:
            with self.subTest(field=field):
                self.api.files["compiled.json"] = json.dumps(json.loads(original) | {field: value}).encode()
                with self.assertRaises(ValueError):
                    self.consume()
                self.assertFalse(self.target.exists())
        self.api.files["compiled.json"] = original

    def test_same_sha_wrong_event_ref_or_base_never_selected(self):
        for change in [{"event": "push"}, {"path": "ci-backend.yaml@refs/pull/6/head"},
                       {"repository": {"full_name": "other/repo"}},
                       {"pull_requests": [{"base": {"ref": "main"}}]}]:
            with self.subTest(change=change):
                self.api.candidates = [RUN | change]
                self.assertEqual(consumer.matching_runs(self.api, ENV), [])

    def test_existing_target_jar_is_not_overwritten(self):
        self.target.mkdir()
        (self.target / "old.jar").write_bytes(b"old")
        with self.assertRaisesRegex(ValueError, "already contains"):
            self.consume()

    def test_zip_traversal_duplicate_symlink_and_extra_files_rejected(self):
        for name in ["../stayflow.jar", "nested/stayflow.jar", "evil\\stayflow.jar", "extra.sh"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                consumer.unpack(archive({name: JAR}))
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as output:
            link = zipfile.ZipInfo("stayflow.jar")
            link.external_attr = 0o120777 << 16
            output.writestr(link, "/etc/passwd")
        with self.assertRaises(ValueError):
            consumer.unpack(buffer.getvalue())
        with self.assertRaises(ValueError):
            consumer.unpack(archive({"a.jar": b"", "b.jar": b"", "compiled.json": b"{}"}))

    def test_duplicate_zip_entries_are_rejected(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as output, warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            output.writestr("stayflow.jar", b"one")
            output.writestr("stayflow.jar", b"two")
        with self.assertRaises(ValueError):
            consumer.unpack(buffer.getvalue())

    def test_consumer_requires_job_token_and_workflow_grants_read_actions(self):
        import yaml
        workflow = yaml.safe_load((Path(__file__).resolve().parents[3] / ".github/workflows/ci-frontend.yaml").read_text())
        job = workflow["jobs"]["e2e"]
        self.assertEqual(job["permissions"], {"contents": "read", "actions": "read"})
        step = next(item for item in job["steps"] if item.get("env", {}).get("CI_BACKEND_REUSE") == "true")
        self.assertEqual(step["env"]["CI_ACTIONS_TOKEN"], "${{ secrets.GITEA_TOKEN }}")
        self.assertNotIn("REGISTRY_TOKEN", step["env"])
        self.assertNotIn("REGISTRY_USER", step["env"])
        with self.assertRaisesRegex(ValueError, "job token"):
            consumer.Api(ENV | {"CI_API_URL": "http://localhost/api/v1", "CI_ACTIONS_TOKEN": ""})

    def test_real_http_legacy_download_binds_attempt_and_404_means_pending(self):
        seen = []
        auth = []
        payload = archive(self.api.files)

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append(self.path)
                auth.append(self.headers.get("Authorization"))
                if self.path.startswith("/api/v1/"):
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(b'{"workflow_runs": []}')
                elif "redirect" in self.path:
                    self.send_response(302)
                    self.send_header("Location", "http://127.0.0.1:1/credential-trap")
                    self.end_headers()
                elif self.path.endswith("backend-e2e-compiled?attempt=1"):
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(payload)
                else:
                    self.send_response(404)
                    self.end_headers()

            def log_message(self, *_args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            api = consumer.Api(ENV | {"CI_API_URL": f"http://127.0.0.1:{server.server_port}/api/v1",
                                      "CI_ACTIONS_TOKEN": "fixture-job-token"})
            self.assertEqual(api.artifact(RUN, "backend-e2e-compiled"), self.api.files)
            self.assertEqual(auth, [None])
            self.assertEqual(api.json("/runs"), {"workflow_runs": []})
            self.assertEqual(auth[-1], "token fixture-job-token")
            with self.assertRaisesRegex(ValueError, "public repository"):
                api.artifact(RUN | {"repository": {"private": True}}, "backend-e2e-compiled")
            self.assertIsNone(api.artifact(RUN, "backend-compile-plan"))
            with self.assertRaisesRegex(ValueError, "redirect refused"):
                api.artifact(RUN, "redirect")
            self.assertIn("/owner/repo/actions/runs/21/artifacts/backend-e2e-compiled?attempt=1", seen)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


class CompiledInputsTests(unittest.TestCase):
    def test_stamp_and_validate_reject_changed_source_jar_tests_and_classes(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            (target / "app.jar").write_bytes(JAR)
            (target / "backend-tests.tar.gz").write_bytes(b"compiled tests")
            for name in ["classes", "test-classes"]:
                (target / name).mkdir()
                (target / name / "Main.class").write_bytes(b"compiled bytecode")
            with patch.object(compiled, "TARGET", target), patch.object(compiled, "identity", return_value=META), \
                    patch.object(compiled, "source_hash", return_value="source") as source:
                compiled.stamp()
                self.assertEqual(compiled.validate(), 0)
                source.return_value = "changed"
                with self.assertRaises(ValueError):
                    compiled.validate()
                source.return_value = "source"
                for name in ["app.jar", "backend-tests.tar.gz", "classes/Main.class", "test-classes/Main.class"]:
                    file = target / name
                    original = file.read_bytes()
                    file.write_bytes(b"stale")
                    with self.subTest(name=name), self.assertRaises(ValueError):
                        compiled.validate()
                    file.write_bytes(original)
                (target / "test-classes/Main.class").unlink()
                with self.assertRaises(ValueError):
                    compiled.validate()


if __name__ == "__main__":
    unittest.main()
