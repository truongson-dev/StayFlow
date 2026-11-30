"""Production seal: Prod seal precondition, write-once seal and its resolution on main."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import seal  # noqa: E402
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "infrastructure/ci"))
from lib import gitea  # noqa: E402

pin = seal.pin
TREE, HEAD, RC_SHA = "1" * 40, "2" * 40, "3" * 40
BACKEND = "registry.test/phucbruh/stayflow-backend@sha256:" + "a" * 64
PWA = "registry.test/phucbruh/stayflow-pwa@sha256:" + "b" * 64
CONSOLE = "registry.test/phucbruh/stayflow-console@sha256:" + "c" * 64
ENV = {"REPOSITORY": "PhucBruh/stayflow", "IMAGE_REPOSITORY": "registry.test/phucbruh/stayflow-backend",
       "FE_IMAGE_PREFIX": "registry.test/phucbruh/stayflow", "SEAL_URL": "http://packages.test/stayflow-prod-seal",
       "RELEASE_FRONTEND_URL": "http://packages.test/stayflow-release-frontend", "GITHUB_REF": "refs/heads/release/v0.1.9",
       "GITHUB_SHA": HEAD, "RUN_URL": "http://gitea.test/runs/9", "GITHUB_API_URL": "http://gitea.test/api/v1",
       "GITEA_RELEASE_TOKEN": "token", "REGISTRY": "registry.test", "REGISTRY_USER": "ci", "REGISTRY_TOKEN": "token"}


def entry(app, files):
    return {"app": app, "key": "0.1.9-13", "version": "0.1.9", "build": "13",
            "ledger": f"stayflow-distribution-{app}/0.1.9-13", "manifest_sha256": "d" * 64,
            "files": {name: "e" * 64 for name in files}}


EXTENSION, ANDROID, IOS = entry("extension", ["extension.zip"]), entry("android", ["android.aab", "android.apk"]), entry("ios", ["ios.ipa"])
STAGED = {"source_sha": RC_SHA, "image": BACKEND, "ci_run_url": "http://gitea.test/ci/1",
          "staging_run_url": "http://gitea.test/staging/2"}
MANIFEST = {"schema": 1, "sha": RC_SHA, "tree": TREE, "pwa_image": PWA, "console_image": CONSOLE}


def http_error(code):
    return HTTPError("http://packages.test", code, "status", {}, None)


class Store:
    """In-memory Generic Package files, write-once like Gitea (PUT on an existing file is 409)."""
    def __init__(self, files=None):
        self.files = dict(files or {})
        self.puts = []

    def __call__(self, url, data=None):
        if data is not None:
            if url in self.files:
                raise http_error(409)
            self.files[url] = data
            self.puts.append(url)
            return b""
        if url not in self.files:
            raise http_error(404)
        return self.files[url]


def git(tags=""):
    answers = {("rev-parse", "HEAD"): HEAD, ("rev-parse", "HEAD^{tree}"): TREE, ("tag", "--list", "v0.1.9-prod.*"): tags}
    return lambda *args: answers[args]


class SealCase(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, ENV, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.store = Store({ENV["RELEASE_FRONTEND_URL"] + f"/{RC_SHA}/manifest.json": json.dumps(MANIFEST).encode()})
        self.addCleanup(patch.stopall)
        patch.object(gitea, "request", side_effect=lambda url, *, data=None, **options: self.store(url, data)).start()
        self.resolve = patch.object(pin, "resolve", return_value=("v0.1.9-rc.3", STAGED)).start()
        self.verify_image = patch.object(pin, "verify_image").start()
        self.release_note = patch.object(seal, "release_note", return_value="Ghi chú phát hành").start()
        self.out = io.StringIO()
        quiet = contextlib.redirect_stdout(self.out)
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def release(self, tags=""):
        return seal.precondition(os.environ, git(tags))

    def composed(self, **extra):
        env = {**os.environ, "EXTENSION_ENTRY": json.dumps(EXTENSION), "ANDROID_ENTRY": json.dumps(ANDROID), **extra}
        return seal.compose(self.release(), env)

    def seal_url(self):
        return ENV["SEAL_URL"] + f"/{TREE}/seal.json"


class PreconditionTests(SealCase):
    def test_a_release_without_its_store_release_note_is_refused_before_anything_is_asked(self):
        self.release_note.side_effect = ValueError("Release note infrastructure/deployment/distribution/release-notes/0.1.9.txt is missing")
        git_calls = []
        with self.assertRaisesRegex(ValueError, r"release-notes/0\.1\.9\.txt is missing"):
            seal.precondition(os.environ, lambda *args: git_calls.append(args))
        self.release_note.assert_called_once_with("0.1.9")
        self.resolve.assert_not_called()
        self.verify_image.assert_not_called()
        self.assertEqual((git_calls, self.store.puts), ([], []))

    def test_release_head_equal_to_the_staged_rc_collects_its_images(self):
        release = self.release()
        self.assertEqual(release["images"], {"backend": BACKEND, "pwa": PWA, "console": CONSOLE})
        self.assertEqual((release["rc_tag"], release["rc_sha"], release["release_sha"]), ("v0.1.9-rc.3", RC_SHA, HEAD))
        self.assertEqual(release["prod_tag"], "v0.1.9-prod.1")
        self.assertFalse(release["sealed"])
        self.assertEqual([call.args[0] for call in self.verify_image.call_args_list], [PWA, CONSOLE])

    def test_tree_differing_from_the_last_rc_is_refused(self):
        self.resolve.side_effect = ValueError("Release content differs from the last rc v0.1.9-rc.3")
        with self.assertRaisesRegex(ValueError, "differs from the last rc"):
            self.release()

    def test_tree_equal_to_no_rc_is_refused(self):
        self.resolve.side_effect = ValueError("Release content equals no rc tag")
        with self.assertRaisesRegex(ValueError, "equals no rc"):
            self.release()

    def test_rc_of_another_version_is_refused(self):
        self.resolve.return_value = ("v0.1.8-rc.2", STAGED)
        with self.assertRaisesRegex(ValueError, "not a 0.1.9 rc"):
            self.release()

    def test_only_release_branches(self):
        os.environ["GITHUB_REF"] = "refs/heads/main"
        with self.assertRaisesRegex(ValueError, "release/vX.Y.Z"):
            self.release()
        self.resolve.assert_not_called()

    def test_checkout_must_be_the_dispatched_head(self):
        os.environ["GITHUB_SHA"] = "9" * 40
        with self.assertRaisesRegex(ValueError, "dispatched release head"):
            self.release()

    def test_missing_frontend_manifest_is_refused(self):
        self.store.files.clear()
        with self.assertRaisesRegex(ValueError, "No frontend release manifest"):
            self.release()

    def test_frontend_manifest_of_another_tree_is_refused(self):
        self.store.files[ENV["RELEASE_FRONTEND_URL"] + f"/{RC_SHA}/manifest.json"] = json.dumps({**MANIFEST, "tree": "4" * 40}).encode()
        with self.assertRaisesRegex(ValueError, "rc commit and tree"):
            self.release()

    def test_mutable_image_reference_is_refused(self):
        self.store.files[ENV["RELEASE_FRONTEND_URL"] + f"/{RC_SHA}/manifest.json"] = json.dumps(
            {**MANIFEST, "pwa_image": "registry.test/phucbruh/stayflow-pwa:latest"}).encode()
        with self.assertRaisesRegex(ValueError, "immutable"):
            self.release()

    def test_prod_tag_increments_per_version(self):
        self.assertEqual(self.release("v0.1.9-prod.1\nv0.1.9-prod.2")["prod_tag"], "v0.1.9-prod.3")
        self.assertEqual(seal.next_prod_tag("0.1.9", ["v0.1.10-prod.4", "v0.1.9-prod.x"]), "v0.1.9-prod.1")

    def test_sealed_tree_is_reused_without_a_new_tag(self):
        self.store.files[self.seal_url()] = json.dumps(self.composed()).encode()
        release = self.release("v0.1.9-prod.1")
        self.assertTrue(release["sealed"])
        self.assertEqual(release["prod_tag"], "v0.1.9-prod.1")


class WriteTests(SealCase):
    def test_seal_lists_every_artifact(self):
        record = self.composed(IOS_ENTRY=json.dumps(IOS))
        self.assertEqual(record["images"], {"backend": BACKEND, "pwa": PWA, "console": CONSOLE})
        self.assertEqual(record["apps"]["android"]["files"], ANDROID["files"])
        self.assertEqual(record["apps"]["ios"]["ledger"], "stayflow-distribution-ios/0.1.9-13")
        self.assertEqual((record["rc_tag"], record["release_sha"], record["run_url"]), ("v0.1.9-rc.3", HEAD, ENV["RUN_URL"]))
        self.assertEqual(record["frontend_manifest"], f"stayflow-release-frontend/{RC_SHA}/manifest.json")
        self.assertNotIn("website", record)

    def test_ipa_failure_only_warns(self):
        record = self.composed(IOS_OUTCOME="failure")
        self.assertIsNone(record["apps"]["ios"])
        self.assertTrue(record["warnings"][0].startswith("IPA build failure"))
        self.assertIn("::warning::IPA", self.out.getvalue())

    def test_extension_and_android_are_required(self):
        with self.assertRaisesRegex(ValueError, "android"):
            seal.compose(self.release(), {**os.environ, "EXTENSION_ENTRY": json.dumps(EXTENSION)})

    def test_entry_with_altered_file_list_is_refused(self):
        with self.assertRaisesRegex(ValueError, "exactly android.aab, android.apk"):
            seal.compose(self.release(), {**os.environ, "EXTENSION_ENTRY": json.dumps(EXTENSION),
                                          "ANDROID_ENTRY": json.dumps({**ANDROID, "files": {"android.aab": "e" * 64}})})

    def test_write_once_and_tag_on_the_release_head(self):
        release = self.release()
        env = {**os.environ, "RELEASE": json.dumps(release), "EXTENSION_ENTRY": json.dumps(EXTENSION),
               "ANDROID_ENTRY": json.dumps(ANDROID)}
        calls = []

        def gitea(method, path, body=None, env=None):
            calls.append((method, path, body))
            if method == "GET":
                return {"commit": {"sha": HEAD}} if any(c[0] == "POST" for c in calls) else None
            return {}
        with patch.object(seal, "gitea", side_effect=gitea):
            written = seal.write(env)
        self.assertEqual(self.store.puts, [self.seal_url()])
        post = next(body for method, _, body in calls if method == "POST")
        self.assertEqual((post["tag_name"], post["target"]), ("v0.1.9-prod.1", HEAD))
        self.assertIn("android.apk sha256:", post["message"])
        self.assertEqual(written["prod_tag"], "v0.1.9-prod.1")

    def test_existing_seal_wins_over_a_concurrent_write(self):
        first = self.composed()
        self.store.files[self.seal_url()] = json.dumps(first).encode()
        second = {**first, "sealed_at": "later"}
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            self.assertEqual(seal.put_seal(second), first)
        self.assertIn("keeping the first one", printed.getvalue())
        self.assertEqual(self.store.puts, [])

    def test_tag_on_another_commit_is_refused(self):
        record = self.composed()
        with patch.object(seal, "gitea", return_value={"commit": {"sha": "9" * 40}}), \
                self.assertRaisesRegex(ValueError, "another commit"):
            seal.ensure_tag(record, os.environ)


class ResolveTests(SealCase):
    def main_git(self, tree=TREE):
        return lambda *args: tree

    def test_found(self):
        self.store.files[self.seal_url()] = json.dumps(self.composed()).encode()
        record = seal.resolve(os.environ, self.main_git(), verify=True)
        self.assertEqual(record["images"]["backend"], BACKEND)
        self.assertEqual([call.args[0] for call in self.verify_image.call_args_list][-3:], [BACKEND, PWA, CONSOLE])

    def test_missing_seal_blocks_main(self):
        with self.assertRaisesRegex(ValueError, "Chưa có prod seal cho tree này"):
            seal.resolve(os.environ, self.main_git())

    def test_tree_mismatch_blocks_main(self):
        record = self.composed()
        self.store.files[ENV["SEAL_URL"] + "/" + "5" * 40 + "/seal.json"] = json.dumps(record).encode()
        with self.assertRaisesRegex(ValueError, "tree mismatch"):
            seal.resolve(os.environ, self.main_git("5" * 40))

    def test_seal_of_another_repository_blocks_main(self):
        self.store.files[self.seal_url()] = json.dumps({**self.composed(), "repository": "someone/else"}).encode()
        with self.assertRaisesRegex(ValueError, "another repository"):
            seal.resolve(os.environ, self.main_git())

    def test_cli_outputs_the_images_for_cd(self):
        self.store.files[self.seal_url()] = json.dumps(self.composed()).encode()
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "output"
            with patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}), patch.object(sys, "argv", ["seal.py", "resolve"]), \
                    patch.object(seal, "_git", return_value=TREE):
                seal.main()
            values = dict(line.split("=", 1) for line in output.read_text().splitlines())
        self.assertEqual((values["backend_image"], values["pwa_image"], values["console_image"]), (BACKEND, PWA, CONSOLE))
        self.assertEqual(json.loads(values["seal"])["tree"], TREE)

    def test_cli_missing_seal_exits_with_the_block_message(self):
        with patch.object(sys, "argv", ["seal.py", "resolve"]), patch.object(seal, "_git", return_value=TREE), \
                contextlib.redirect_stderr(io.StringIO()) as error, self.assertRaises(SystemExit) as stop:
            seal.main()
        self.assertEqual(stop.exception.code, 1)
        self.assertIn("::error::Chưa có prod seal cho tree này", error.getvalue())


if __name__ == "__main__":
    unittest.main()
