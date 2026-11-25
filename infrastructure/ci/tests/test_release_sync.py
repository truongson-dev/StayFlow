"""Real Git merge shapes and fail-closed previous-release validation, offline."""
import copy
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib import release_sync  # noqa: E402


class ReleaseSyncTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "ci@example.invalid")
        self.git("config", "user.name", "CI fixture")
        (self.root / "code").write_text("base")
        self.commit("base")
        self.git("checkout", "-qb", "release/v1")
        (self.root / "code").write_text("release-only code already validated")
        self.parent = self.commit("release")
        self.git("checkout", "-q", "main")
        self.git("commit", "--allow-empty", "-qm", "main advanced")
        self.git("checkout", "-q", "release/v1")
        self.git("merge", "--no-ff", "-qm", "sync main", "main")
        self.source = self.git("rev-parse", "HEAD")
        self.env = {"EVENT": "push", "REF": "refs/heads/release/v1", "SOURCE_SHA": self.source,
                    "BASE_SHA": self.parent, "REPOSITORY": "owner/repo", "CI_REPOSITORY": "owner/repo"}
        self.runs = [{"id": number, "head_sha": self.parent, "repository": {"full_name": "owner/repo"},
                      "path": workflow + "@refs/heads/release/v1", "event": "push",
                      "status": "completed", "conclusion": "success"}
                     for number, workflow in enumerate(release_sync.WORKFLOWS, 1)]

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True, stderr=subprocess.DEVNULL).strip()

    def commit(self, message):
        self.git("add", ".")
        self.git("commit", "-qm", message)
        return self.git("rev-parse", "HEAD")

    def validate(self, env=None, runs=None):
        with patch.object(release_sync, "Api") as api:
            api.return_value.json.return_value = {"workflow_runs": self.runs if runs is None else runs}
            return release_sync.validated_parent(env or self.env, cwd=self.root)

    def test_sync_main_keeps_first_parent_tree_and_reuses_both_successful_workflows(self):
        self.assertEqual(self.git("rev-parse", "HEAD^1"), self.parent)
        self.assertNotEqual(self.git("rev-parse", "HEAD^2^{tree}"), self.git("rev-parse", "HEAD^{tree}"))
        self.assertEqual(self.git("rev-parse", "HEAD^1^{tree}"), self.git("rev-parse", "HEAD^{tree}"))
        self.assertEqual(self.validate(), self.parent)

    def test_every_file_change_including_prose_modes_deletions_and_symlinks_requires_ci(self):
        for change in ("content", "docs", "mode", "delete", "rename", "symlink"):
            with self.subTest(change=change):
                self.git("reset", "--hard", self.parent)
                if change == "content":
                    (self.root / "code").write_text("unvalidated")
                elif change == "docs":
                    (self.root / "README.md").write_text("changed prose is still a different tree")
                elif change == "mode":
                    (self.root / "code").chmod(0o755)
                elif change == "delete":
                    (self.root / "code").unlink()
                elif change == "rename":
                    (self.root / "code").rename(self.root / "renamed")
                else:
                    (self.root / "link").symlink_to("code")
                self.git("add", ".")
                tree = self.git("write-tree")
                # A merge whose resolution changes files must not get green by having two parents.
                merged = self.git("commit-tree", tree, "-p", self.parent, "-p", "main", "-m", "changed merge")
                self.git("reset", "--hard", merged)
                with patch.object(release_sync, "Api") as api:
                    self.assertEqual(release_sync.validated_parent({**self.env, "SOURCE_SHA": merged}, self.root), "")
                    api.assert_not_called()

    def test_new_branch_batch_push_missing_history_wrong_checkout_and_manual_run_do_not_skip(self):
        for change in ({"BASE_SHA": "0" * 40}, {"BASE_SHA": "a" * 40}, {"SOURCE_SHA": self.parent},
                       {"SOURCE_SHA": "missing"}, {"BASE_SHA": ""}, {"EVENT": "pull_request"},
                       {"EVENT": "workflow_dispatch"}, {"REF": "refs/heads/develop"}):
            with self.subTest(change=change):
                self.assertEqual(self.validate({**self.env, **change}), "")
        (self.root / "code").write_text("changed code pushed with an empty commit")
        changed = self.commit("unvalidated")
        self.git("commit", "--allow-empty", "-qm", "empty")
        source = self.git("rev-parse", "HEAD")
        self.assertEqual(release_sync.unchanged_parent({**self.env, "SOURCE_SHA": source}, self.root), "")
        self.assertEqual(release_sync.unchanged_parent(
            {**self.env, "SOURCE_SHA": source, "BASE_SHA": changed}, self.root), changed)
        self.assertEqual(self.validate({**self.env, "SOURCE_SHA": source, "BASE_SHA": changed}), "")

    def test_failed_pending_missing_wrong_ref_repository_event_or_sha_never_authorize_reuse(self):
        for change in ({"conclusion": "failure"}, {"conclusion": "cancelled"}, {"conclusion": "skipped"},
                       {"status": "in_progress"}, {"conclusion": None}, {"event": "pull_request"},
                       {"path": "ci-backend.yaml@refs/heads/release/other"}, {"head_sha": self.source},
                       {"repository": {"full_name": "fork/repo"}}):
            runs = copy.deepcopy(self.runs)
            runs[0].update(change)
            with self.subTest(change=change):
                self.assertEqual(self.validate(runs=runs), "")
        self.assertEqual(self.validate(runs=self.runs[:1]), "")
        self.assertEqual(self.validate(runs=[]), "")
        self.assertEqual(self.validate(runs=[*self.runs, {**self.runs[0], "id": 3, "conclusion": "failure"}]), "")

    def test_unavailable_or_malformed_api_does_not_authorize_reuse(self):
        for failure in (OSError("unavailable"), ValueError("bad response"), KeyError("missing"), TypeError("malformed")):
            with patch.object(release_sync, "Api", side_effect=failure):
                self.assertEqual(release_sync.validated_parent(self.env, self.root), "")
        for runs in (None, {}, [None], ["success"], [{"id": 1, "repository": None}],
                     [{**self.runs[0], "id": "1"}]):
            with self.subTest(runs=runs), patch.object(release_sync, "Api") as api:
                api.return_value.json.return_value = {"workflow_runs": runs}
                self.assertEqual(release_sync.validated_parent(self.env, self.root), "")


if __name__ == "__main__":
    unittest.main()
