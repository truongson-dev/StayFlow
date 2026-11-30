"""The shared CI code behaves as each caller needs: redirects, size caps, credentials, write-once, outputs, grammar."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib import actions, evidence, gitea, http_client, ledger, outputs, policy, versions  # noqa: E402

DIGEST = "a" * 64


class Server:
    """Local package registry: `files` maps a path to (status, body); every request is recorded."""

    def __init__(self):
        self.files, self.seen = {}, []
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def respond(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length) if length else b""
                owner.seen.append((self.command, self.path, self.headers.get("Authorization"), body))
                status, payload = owner.files.get((self.command, self.path), (404, b""))
                self.send_response(status)
                if status == 302:
                    self.send_header("Location", "/elsewhere")
                self.end_headers()
                self.wfile.write(payload)

            do_GET = do_PUT = respond

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.server = Server()
        self.addCleanup(self.server.close)
        self.base = self.server.url + "/api/packages/o/generic/pkg"

    def packages(self, **options):
        return gitea.Packages(self.base, lambda: http_client.basic_headers("user", "token"), timeout=5, **options)

    def test_credentials_are_sent_as_basic_and_missing_ones_are_the_callers_message(self):
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/a.json")] = (200, b"{}")
        self.assertEqual(self.packages().get("v1", "a.json"), b"{}")
        self.assertTrue(self.server.seen[0][2].startswith("Basic "))
        with self.assertRaisesRegex(ValueError, "need credentials"):
            http_client.basic_headers("", "token", "need credentials")
        self.assertEqual(http_client.token_headers("t"), {"Authorization": "token t"})

    def test_registry_auth_unset_is_a_key_error_or_the_same_value_error(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(KeyError):
                gitea.registry_auth()()
            with self.assertRaisesRegex(ValueError, "Package credentials required"):
                gitea.registry_auth("Package credentials required", unset_is_error=False)()

    def test_redirect_policy_is_the_callers(self):
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/a")] = (302, b"")
        self.server.files[("GET", "/elsewhere")] = (200, b"moved")
        self.assertEqual(self.packages(redirects=True).get("v1", "a"), b"moved")
        with self.assertRaises(HTTPError) as error:
            self.packages(redirects=False).get("v1", "a")
        self.assertEqual(error.exception.code, 302)
        with self.assertRaisesRegex(ValueError, "no redirects here"):
            self.packages(redirects="no redirects here").get("v1", "a")

    def test_size_cap_cuts_silently_or_fails_with_the_callers_message(self):
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/big")] = (200, b"x" * 100)
        self.assertEqual(self.packages(limit=10).get("v1", "big"), b"x" * 10)
        with self.assertRaisesRegex(ValueError, "Oversized"):
            self.packages(limit=10, oversize="Oversized package metadata").get("v1", "big")
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/small")] = (200, b"x" * 10)
        self.assertEqual(self.packages(limit=10, oversize="Oversized").get("v1", "small"), b"x" * 10)

    def test_credential_free_endpoint_refuses_embedded_credentials(self):
        for bad in ("ftp://host/x", "http://user:pw@host/x", "http://host/x#frag", "http:///x"):
            with self.subTest(url=bad), self.assertRaisesRegex(ValueError, "credential-free"):
                http_client.endpoint(bad)
        http_client.endpoint("https://host/x")
        with self.assertRaisesRegex(ValueError, "credential-free"):
            gitea.Packages("http://u:p@host/x", dict, timeout=1, credential_free=True).get("v", "n")

    def test_listing_is_read_from_the_v1_route_and_a_missing_version_is_empty(self):
        self.server.files[("GET", "/api/v1/packages/o/generic/pkg/v1/files")] = (200, json.dumps([{"name": "a"}]).encode())
        self.assertEqual(self.packages().files("v1"), [{"name": "a"}])
        self.assertEqual(self.packages().files("v2"), [])

    def test_put_once_accepts_an_identical_409_and_refuses_a_different_one(self):
        route = ("PUT", "/api/packages/o/generic/pkg/v1/a")
        self.server.files[route] = (409, b"")
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/a")] = (200, b"same")
        self.packages().put_once("v1", "a", b"same")
        with self.assertRaises(HTTPError):
            self.packages().put_once("v1", "a", b"other")
        with self.assertRaisesRegex(ValueError, "differs"):
            self.packages().put_once("v1", "a", b"other", differs=lambda: ValueError("differs"))
        self.server.files[("GET", "/api/v1/packages/o/generic/pkg/v1/files")] = (
            200, json.dumps([{"name": "a", "sha256": DIGEST}]).encode())
        self.packages().put_once("v1", "a", b"other", digest=DIGEST)
        with self.assertRaises(HTTPError):
            self.packages().put_once("v1", "a", b"other", digest="b" * 64)
        self.server.files[route] = (500, b"")
        with self.assertRaises(HTTPError):
            self.packages().put_once("v1", "a", b"same")

    def test_stream_hashes_what_it_copies(self):
        self.server.files[("GET", "/api/packages/o/generic/pkg/v1/f")] = (200, b"abc")
        with self.packages().stream("v1", "f") as response, tempfile.TemporaryFile() as target:
            digest = http_client.copy_hashed(response, target)
            target.seek(0)
            self.assertEqual(target.read(), b"abc")
        self.assertEqual(digest, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")

    def test_actions_api_sends_the_token_except_for_the_public_artifact_route(self):
        self.server.files[("GET", "/api/v1/repos/o/r/actions/runs")] = (200, b'{"workflow_runs": []}')
        self.server.files[("GET", "/o/r/actions/runs/1/artifacts/n?attempt=1")] = (200, b"zip")
        api = actions.Api({"CI_API_URL": self.server.url + "/api/v1", "CI_REPOSITORY": "o/r", "CI_ACTIONS_TOKEN": "tok"})
        self.assertEqual(api.json("/runs"), {"workflow_runs": []})
        self.assertEqual(self.server.seen[-1][2], "token tok")
        run = {"id": 1, "run_attempt": 1, "repository": {"private": False}}
        self.assertEqual(api.artifact_bytes(run, "n"), b"zip")
        self.assertIsNone(self.server.seen[-1][2])
        self.assertIsNone(api.read("/o/r/missing", artifact=True))
        with self.assertRaisesRegex(ValueError, "HTTP 404"):
            api.read("/missing")
        with self.assertRaisesRegex(ValueError, "Missing or invalid"):
            actions.Api({"CI_API_URL": self.server.url + "/api/v1", "CI_REPOSITORY": "o/r", "CI_ACTIONS_TOKEN": "a b"})


class OutputsTests(unittest.TestCase):
    def test_bool_list_and_dict_are_json_everything_else_is_text(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "out")
            outputs.write_to(path, {"a": True, "b": False, "c": ["x"], "d": {"k": 1}, "e": "text", "f": 3})
            self.assertEqual(path.read_text(), 'a=true\nb=false\nc=["x"]\nd={"k":1}\ne=text\nf=3\n')

    def test_a_multiline_value_is_refused_and_nothing_is_written(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "out")
            with self.assertRaisesRegex(ValueError, "Multiline"):
                outputs.write_to(path, {"ok": "1", "bad": "a\nforged=1"})
            self.assertFalse(path.exists())

    def test_write_goes_to_github_output(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"GITHUB_OUTPUT": str(Path(directory, "o"))}):
            outputs.write(mode="sync")
            self.assertEqual(Path(directory, "o").read_text(), "mode=sync\n")


class GrammarTests(unittest.TestCase):
    def test_each_named_rc_grammar_keeps_its_callers_bounds(self):
        cases = {  # tag: (RC_TAG, RC_TAG_ASCII, RC_TAG_BOUNDED)
            "v0.1.6-rc.1": (True, True, True),
            "v10.20.30-rc.12": (True, True, True),
            "v0.1.6-rc.0": (False, False, False),
            "v0.1.6": (False, False, False),
            "v01.1.6-rc.1": (True, True, False),
            "v0.1.6-rc.10000": (True, True, False),
            "v12345.1.6-rc.1": (True, True, False),
            "v0.1.6-rc.1\n": (False, False, False),
            "v٠.1.6-rc.1": (True, False, False),
        }
        for tag, expected in cases.items():
            got = tuple(bool(pattern.fullmatch(tag)) for pattern in (versions.RC_TAG, versions.RC_TAG_ASCII, versions.RC_TAG_BOUNDED))
            self.assertEqual(got, expected, repr(tag))

    def test_release_ref_and_versions(self):
        self.assertEqual(versions.RELEASE_REF.fullmatch("refs/heads/release/v0.1.14").group(1), "0.1.14")
        self.assertIsNone(versions.RELEASE_REF.fullmatch("refs/heads/release/v01.1.1"))
        self.assertEqual(versions.version("1.2.3"), (1, 2, 3))
        with self.assertRaises(ValueError):
            versions.version("1.2")


class RulesTests(unittest.TestCase):
    def test_immutable_image_needs_the_repository_prefix_and_a_digest(self):
        prefix = "reg/repo@sha256:"
        self.assertTrue(evidence.immutable_image(prefix + DIGEST, prefix))
        for image in (prefix + "a" * 63, "other/repo@sha256:" + DIGEST, None, 3):
            self.assertFalse(evidence.immutable_image(image, prefix))

    def test_age_window_and_daily_versions(self):
        from datetime import datetime, timezone
        now = datetime(2026, 11, 5, 12, tzinfo=timezone.utc)
        self.assertTrue(evidence.within_age("2026-11-05T00:00:00+00:00", now, 86400))
        self.assertFalse(evidence.within_age("2026-11-04T11:59:59+00:00", now, 86400))
        self.assertFalse(evidence.within_age("2026-11-05T13:00:00+00:00", now, 86400))
        self.assertEqual(evidence.daily_versions("id", 2, now), ["id-20261105", "id-20261104"])
        self.assertTrue(evidence.is_cyclonedx('{"bomFormat": "CycloneDX"}'))

    def test_registry_manifest_verification_retries_a_post_push_visibility_delay(self):
        image = "registry/repository@sha256:" + DIGEST
        delayed = evidence.subprocess.CalledProcessError(1, ["docker", "manifest", "inspect"])
        with patch.object(evidence.subprocess, "run", side_effect=[None, delayed, None, None]) as run, \
             patch.object(evidence.time, "sleep") as sleep:
            evidence.verify_images([image], "registry", "user", "token")
        inspections = [call.args[0] for call in run.call_args_list if call.args[0][1:3] == ["manifest", "inspect"]]
        self.assertEqual(inspections, [["docker", "manifest", "inspect", "--insecure", image]] * 2)
        sleep.assert_called_once_with(evidence.MANIFEST_RETRY_DELAYS[0])

    def test_registry_manifest_verification_remains_bounded_and_logs_out_on_failure(self):
        image = "registry/repository@sha256:" + DIGEST

        def run(command, **_):
            if command[1:3] == ["manifest", "inspect"]:
                raise evidence.subprocess.CalledProcessError(1, command)

        with patch.object(evidence.subprocess, "run", side_effect=run) as execute, \
             patch.object(evidence.time, "sleep") as sleep, self.assertRaises(evidence.subprocess.CalledProcessError):
            evidence.verify_images([image], "registry", "user", "token")
        inspections = [call.args[0] for call in execute.call_args_list if call.args[0][1:3] == ["manifest", "inspect"]]
        self.assertEqual(len(inspections), len(evidence.MANIFEST_RETRY_DELAYS) + 1)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], list(evidence.MANIFEST_RETRY_DELAYS))
        self.assertEqual(execute.call_args_list[-1].args[0], ["docker", "logout", "registry"])

    def test_events_that_may_inherit_are_the_lanes_own(self):
        env = {"EVENT": "workflow_dispatch", "REF": "refs/heads/release/v1", "SOURCE_SHA": "a" * 40}
        with patch.object(policy, "develop_commit", return_value="d" * 40):
            self.assertTrue(policy.inherits_develop_validation(env, ("push", "workflow_dispatch")))
            self.assertFalse(policy.inherits_develop_validation(env, ("push",)))
            self.assertFalse(policy.inherits_develop_validation({**env, "SOURCE_SHA": "zz"}, ("push",)))

    def test_required_steps_follow_the_real_outcomes(self):
        policy.require_steps({"a": {"outcome": "success"}, "b": {"outcome": "skipped"}}, [("a", True), ("b", False)])
        for steps in ({"a": {"outcome": "skipped"}}, {}, {"a": {"outcome": "success"}, "b": {"outcome": "failure"}}):
            with self.assertRaises(ValueError):
                policy.require_steps(steps, [("a", True), ("b", False)])

    def test_sealed_app_entry_contract(self):
        entry = {"app": "extension", "key": "0.1.2-3", "ledger": "stayflow-distribution-extension/0.1.2-3",
                 "manifest_sha256": DIGEST, "files": {"extension.zip": DIGEST}, "version": "0.1.2", "build": "3"}
        self.assertIs(ledger.validate_app("extension", entry), entry)
        for field, value in (("key", "bad"), ("files", {}), ("ledger", "x"), ("manifest_sha256", 1), ("build", "")):
            with self.subTest(field=field), self.assertRaises(ValueError):
                ledger.validate_app("extension", {**entry, field: value})


if __name__ == "__main__":
    unittest.main()
