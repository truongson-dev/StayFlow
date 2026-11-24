"""Production resolves the image the last staged rc ran, never a rebuilt one."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib import gitea, pin  # noqa: E402

IMAGE = "registry/repo@sha256:" + "a" * 64


def git(root, *args):
    return subprocess.check_output(["git", "-c", "user.name=CI", "-c", "user.email=ci@example.test", *args],
                                   cwd=root, text=True).strip()


class FinalRcTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = self.tmp.name
        git(self.root, "init", "-q")
        self.commit("one")

    def commit(self, content):
        Path(self.root, "file").write_text(content)
        git(self.root, "add", "."); git(self.root, "commit", "-qm", content)
        return git(self.root, "rev-parse", "HEAD")

    def resolve_tag(self):
        tags = git(self.root, "tag", "--list").split()
        return pin.final_rc(tags, lambda ref: git(self.root, "rev-parse", ref + "^{tree}"))

    def test_main_ships_the_last_rc_with_identical_content(self):
        git(self.root, "tag", "v0.1.1-rc.1"); self.commit("two"); git(self.root, "tag", "v0.1.1-rc.2")
        # A merge commit has a new SHA but the release tree, so the rc is found by content.
        git(self.root, "commit", "-q", "--amend", "-m", "merge")
        self.assertEqual(self.resolve_tag(), "v0.1.1-rc.2")

    def test_main_that_differs_from_every_rc_is_refused(self):
        git(self.root, "tag", "v0.1.1-rc.1"); self.commit("later")
        with self.assertRaisesRegex(ValueError, "equals no rc"): self.resolve_tag()

    def test_an_earlier_rc_is_refused_when_a_later_one_exists(self):
        git(self.root, "tag", "v0.1.1-rc.1")
        self.commit("two"); git(self.root, "tag", "v0.1.1-rc.2")
        git(self.root, "reset", "-q", "--hard", "HEAD~1")
        with self.assertRaisesRegex(ValueError, "last rc v0.1.1-rc.2"): self.resolve_tag()

    def test_other_tags_are_not_rc_tags(self):
        git(self.root, "tag", "v0.1.1"); git(self.root, "tag", "v0.1.1-rc.0"); git(self.root, "tag", "nightly")
        with self.assertRaisesRegex(ValueError, "equals no rc"): self.resolve_tag()


class PinTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, REPOSITORY="org/repo", IMAGE_REPOSITORY="registry/repo",
                         EVIDENCE_URL="http://registry/api/packages/org/generic/ci", REGISTRY="registry",
                         REGISTRY_USER="user", REGISTRY_TOKEN="token", GITHUB_RUN_ID="7")
        env.start(); self.addCleanup(env.stop)
        self.sha = "b" * 40
        self.pin = {"schema": 1, "repository": "org/repo", "tag": "v0.1.1-rc.1", "source_sha": self.sha,
                    "image": IMAGE, "ci_run_url": "ci", "staging_run_url": "st", "pinned_at": "now"}

    def test_pin_must_name_this_rc_commit_and_an_immutable_image(self):
        pin.validate_pin(self.pin, "v0.1.1-rc.1", self.sha)
        for field, value in (("tag", "v0.1.1-rc.2"), ("repository", "x/y"), ("source_sha", "c" * 40),
                             ("image", "registry/repo:mutable"), ("image", "other/repo@sha256:" + "a" * 64), ("schema", 0)):
            with self.subTest(field=field), self.assertRaises(ValueError):
                pin.validate_pin({**self.pin, field: value}, "v0.1.1-rc.1", self.sha)

    def test_publish_writes_one_append_only_pin_for_the_staged_image(self):
        env = {"STAGING_TAG": "v0.1.1-rc.1", "STAGING_SHA": self.sha, "STAGING_IMAGE": IMAGE,
               "STAGING_CI_RUN_URL": "ci", "STAGING_RUN_URL": "st", "REPOSITORY": "org/repo", "GITHUB_RUN_ID": "7"}
        with patch.object(gitea.Packages, "put") as put:
            name, published = pin.publish(env)
        version, written, data = put.call_args.args
        self.assertEqual((version, written), ("staged-v0.1.1-rc.1", name))
        self.assertEqual(json.loads(data)["image"], IMAGE)
        with self.assertRaises(ValueError): pin.publish({**env, "STAGING_TAG": "v0.1.1"})

    def test_resolve_uses_the_newest_valid_pin_and_requires_one(self):
        tag, sha = "v0.1.1-rc.1", self.sha
        with patch.object(pin, "_git", side_effect=lambda *a: {"tag": tag, "rev-parse": sha}.get(a[0], tag)), \
             patch.object(pin, "final_rc", return_value=tag), patch.object(pin, "verify_image") as verify:
            good = json.dumps(self.pin).encode()
            bad = json.dumps({**self.pin, "image": "registry/repo:mutable"}).encode()
            with patch.object(pin, "_pin_names", return_value=["pin-2", "pin-1"]), \
                 patch.object(pin, "_read", side_effect=lambda t, n: bad if n == "pin-2" else good):
                self.assertEqual(pin.resolve()[1]["image"], IMAGE)
            verify.assert_called_once_with(IMAGE, os.environ)
            with patch.object(pin, "_pin_names", return_value=[]), self.assertRaisesRegex(ValueError, "no valid staged pin"):
                pin.resolve()


if __name__ == "__main__":
    unittest.main()
