"""Backend input identity and event policy. No registry or workflow side effects."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import policy as shared  # noqa: E402

# Bump when the evidence contract changes. Policy changes also change the input hash.
SCHEMA = 1
MAX_AGE_SECONDS = 24 * 60 * 60
SOURCE_CHECKS = ("build", "format-lint", "sast", "dependencies")


def relevant(path):
    """Ignore only known prose/dev paths, never arbitrary docs or Markdown in resources."""
    if path.startswith(".github/actions/"):
        return True
    if path.startswith(("infrastructure/ci/images/", "infrastructure/ci/lib/", "infrastructure/ci/runner/")) and not path.endswith(".md"):
        return True
    if path in (".gitleaks.toml", ".gitleaksignore", "AGENTS.md", "CLAUDE.md", "ARCHITECTURE.md", ".gitattributes", ".gitmodules", ".editorconfig"):
        return True
    if path == ".github/workflows/ci-backend.yaml":
        return True
    if path.startswith(".github/scripts/"):
        return not path.endswith(".md")
    if not path.startswith("backend/"):
        return False
    parts = PurePosixPath(path).parts
    if len(parts) == 2 and path.endswith(".md"):
        return False
    if path.startswith(("backend/docs/", "infrastructure/deployment/docs/")) or path == "backend/ci/README.md":
        return False
    return path not in ("backend/.env.example", "backend/Dockerfile.dev", "backend/Dockerfile.dev.dockerignore")


def fingerprint(ref="HEAD", cwd=None):
    # Git objects capture content, executable bits, deletions and renames; no working-tree cache.
    entries = shared.tree_entries(ref, cwd, relevant)
    if not entries:
        raise ValueError("No backend inputs found")
    return hashlib.sha256(json.dumps(entries, ensure_ascii=True, separators=(",", ":")).encode()).hexdigest()


def event_mode(env):
    event, base, head = (env.get(k, "") for k in ("EVENT", "BASE", "HEAD"))
    if event == "pull_request" and base == "main":
        if env.get("HEAD_REPOSITORY") != env.get("REPOSITORY"):
            raise ValueError("Main accepts source branches from this repository only")
        if head.startswith("release/"):
            return "promote"
        if head.startswith("hotfix/"):
            return "publish"
        raise ValueError("Main accepts release/ or hotfix/ only")
    if event in ("push", "workflow_dispatch") and env.get("REF", "").startswith("refs/heads/release/"):
        return "publish"
    # Every pull request into a release builds the image it would ship; only develop's content skips tests.
    if event == "pull_request" and base.startswith("release/"):
        if env.get("HEAD_REPOSITORY") != env.get("REPOSITORY"):
            raise ValueError("Release accepts source branches from this repository only")
        return "publish"
    if event in ("pull_request", "workflow_dispatch"):
        return "check"
    raise ValueError("Unsupported backend CI event")


EVENTS = ("push", "workflow_dispatch")  # release-ref events whose content may come from protected develop


def develop_source(env, cwd=None):
    """Return the protected-develop commit whose tree equals this release source, or "" when none does."""
    return shared.develop_source(env, EVENTS, cwd)


def inherits_develop_validation(env, cwd=None):
    return shared.inherits_develop_validation(env, EVENTS, cwd)


def source_changed(env):
    if env.get("EVENT") != "pull_request":
        return True
    base, head = env.get("BASE_SHA", ""), env.get("SOURCE_SHA", "")
    if not all(re.fullmatch(r"[0-9a-f]{40}", sha) for sha in (base, head)):
        return True
    try:
        common = subprocess.check_output(["git", "merge-base", base, head], text=True).strip()
        return fingerprint(common) != fingerprint(head)
    except (subprocess.CalledProcessError, ValueError):
        return True  # Unknown history never authorizes skipping checks.


if __name__ == "__main__":
    import sys
    print(fingerprint(sys.argv[1] if len(sys.argv) > 1 else "HEAD"))
