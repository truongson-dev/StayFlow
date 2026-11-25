"""Release-event and gate rules that the backend and frontend planners share."""
import re
import subprocess

from .release_sync import develop_commit

_SHA = re.compile(r"[0-9a-f]{40}")


def tree_entries(ref, cwd, relevant):
    """[path, git metadata] of every tracked file of `ref` that `relevant` keeps; content, mode and renames included."""
    raw = subprocess.check_output(["git", "ls-tree", "-rz", "--full-tree", ref], cwd=cwd)
    entries = []
    for entry in raw.split(b"\0"):
        if not entry:
            continue
        metadata, path = entry.split(b"\t", 1)
        name = path.decode("utf-8")
        if relevant(name):
            entries.append([name, metadata.decode("ascii")])
    return entries


def develop_source(env, events, cwd=None):
    """The protected-develop commit whose tree equals this release source, or "" when none does.

    Content decides, not the head branch name: any same-repository source into release/** qualifies.
    `events` are the push-like events of a release ref that may inherit; each lane names its own.
    """
    event, base = env.get("EVENT", ""), env.get("BASE", "")
    same_repository = env.get("HEAD_REPOSITORY") == env.get("REPOSITORY")
    eligible = (
        (event in events and env.get("REF", "").startswith("refs/heads/release/"))
        or (event == "pull_request" and base.startswith("release/") and same_repository)
    )
    source = env.get("SOURCE_SHA", "")
    if not eligible or not _SHA.fullmatch(source):
        return ""
    return develop_commit(source, cwd)


def inherits_develop_validation(env, events, cwd=None):
    """Trust only release refs whose exact content already came through protected develop."""
    return bool(develop_source(env, events, cwd))


def require_steps(steps, needed):
    """Real step outcomes, never an inferred success from a skipped job: `needed` is [(step, required?)]."""
    for name, required in needed:
        accepted = ("success",) if required else ("skipped", "")
        if steps.get(name, {}).get("outcome") not in accepted:
            raise ValueError(f"Required step did not satisfy the plan: {name}")
