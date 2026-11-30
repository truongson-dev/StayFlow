"""Reuse successful release validation only for an unchanged push, never a new tree.

Shared by backend, frontend and deployment planning. No writes or retries.
"""
from pathlib import Path
import re
import subprocess
from urllib.parse import urlencode

from .actions import Api

ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ("ci-backend.yaml", "ci-frontend.yaml")


def develop_commit(source, cwd=ROOT):
    """Return the newest develop merge holding exactly the tree of source, or "" when none does.

    Only first-parent commits passed the develop gates. The tree decides, so the merge commits a release sync adds
    around that content, and the name of its branch, cannot hide already validated source.
    """
    try:
        def git(*args):
            return subprocess.check_output(["git", *args], cwd=cwd, text=True, stderr=subprocess.DEVNULL).strip()
        tree = git("rev-parse", f"{source}^{{tree}}")
        history = git("log", "--first-parent", "--format=%H %T", "refs/remotes/origin/develop")
    except (subprocess.CalledProcessError, OSError):
        return ""
    return next((commit for commit, commit_tree in map(str.split, history.splitlines()) if commit_tree == tree), "")


def unchanged_parent(env, cwd=ROOT):
    """The push must advance exactly its first parent and preserve the WHOLE Git tree.

    Checking before as well prevents a multi-commit push (changed code followed by
    an empty commit) or branch creation from borrowing unrelated green validation.
    """
    if env.get("EVENT") != "push" or not env.get("REF", "").startswith("refs/heads/release/"):
        return ""
    source, before = env.get("SOURCE_SHA", ""), env.get("BASE_SHA", "")
    if not all(re.fullmatch(r"[0-9a-f]{40}", sha) and sha != "0" * 40 for sha in (source, before)):
        return ""
    try:
        def git(*args):
            return subprocess.check_output(["git", *args], cwd=cwd, text=True, stderr=subprocess.DEVNULL).strip()
        if git("rev-parse", "HEAD") != source or git("rev-parse", source + "^1") != before:
            return ""
        if git("rev-parse", source + "^{tree}") == git("rev-parse", before + "^{tree}"):
            return before
    except (subprocess.CalledProcessError, OSError):
        pass
    return ""


def validated_parent(env, cwd=ROOT):
    """Both latest matching release workflows must have completed successfully.

    A successful workflow includes its always-running, fail-closed merge gate.
    Use the existing job-scoped Actions read transport, not package credentials.
    Missing history, token, API data or successful validation never permits reuse.
    """
    parent = unchanged_parent(env, cwd)
    if not parent:
        return ""
    try:
        api = Api(env)
        runs = api.json("/runs?" + urlencode({"head_sha": parent, "limit": 100}))["workflow_runs"]
        if not isinstance(runs, list) or any(
            not isinstance(run, dict) or not isinstance(run.get("repository"), dict)
            or type(run.get("id")) is not int or run["id"] < 1 for run in runs
        ):
            raise ValueError("Malformed release workflow inventory")
        for workflow in WORKFLOWS:
            matching = [run for run in runs if run.get("head_sha") == parent
                        and run.get("repository", {}).get("full_name") == env["REPOSITORY"]
                        and run.get("path") == workflow + "@" + env["REF"]
                        and run.get("event") in ("push", "workflow_dispatch")]
            latest = max(matching, key=lambda run: run["id"])
            if latest.get("status") != "completed" or latest.get("conclusion") != "success":
                return ""
    except (OSError, ValueError, KeyError, TypeError):
        print("Previous release validation unavailable; unchanged-push reuse is not authorized")
        return ""
    return parent


def require_sync(env):
    if not validated_parent(env):
        raise ValueError("Unchanged release push requires identical first-parent tree and successful previous release CI")
