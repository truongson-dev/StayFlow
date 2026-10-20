"""Frontend impact selection and immutable input identity; no network side effects."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "infrastructure/ci"))
from lib import policy as shared  # noqa: E402
APPS = ("console", "extension", "mobile", "pwa")
CHECKS = ("checks", "e2e", "ios", "sast", "cve")
# Release build lane: separate from tests; every planned build, store uploads included, is required.
BUILD_JOBS = ("build-web", "build-ipa", "build-aab", "release-manifest")
MAX_AGE = 86400


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd)


def relevant(path):
    if path.startswith(".github/actions/"):
        return True
    if path.startswith(("infrastructure/ci/images/", "infrastructure/ci/lib/", "infrastructure/ci/runner/",
                        "infrastructure/ci/waydroid/")) and not path.endswith(".md"):
        return True
    if path in (".gitleaks.toml", ".gitleaksignore", "AGENTS.md", "CLAUDE.md", "ARCHITECTURE.md", ".editorconfig", ".gitattributes"):
        return True
    if path.startswith((".github/workflows/ci-frontend", ".github/workflows/ci-ios")):
        return True
    if path in ("backend/ci/install-tool.sh", "backend/ci/semgrep.py"):
        return True
    if path.startswith("backend/"):
        return path.startswith(("backend/src/", "backend/ci/")) or path in ("backend/pom.xml", "backend/mvnw", "backend/.mvn/wrapper/maven-wrapper.properties")
    if not path.startswith("frontend/"):
        return False
    # Only known prose is ignored. Markdown in public/assets or source remains input.
    return not (path in ("frontend/README.md", "frontend/tooling/ci/README.md") or
                path.startswith(("frontend/docs/", "frontend/.agents/")))


def fingerprint(ref="HEAD", cwd=ROOT, configuration=None):
    entries = shared.tree_entries(ref, cwd, relevant)
    if not entries:
        raise ValueError("No frontend inputs found")
    return hashlib.sha256(json.dumps([entries, configuration or {}], sort_keys=True).encode()).hexdigest()


def package_affected(paths, root=ROOT):
    """Manifest dependency graph, including transitive consumers and deleted packages."""
    packages = {}
    for manifest in (root / "frontend").glob("*/*/package.json"):
        data = json.loads(manifest.read_text())
        dependencies = set()
        for kind in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
            dependencies.update(data.get(kind, {}))
        packages[data["name"]] = (manifest.parent.relative_to(root).as_posix(), dependencies)
    changed = set()
    for path in filter(relevant, paths):
        matches = [name for name, (directory, _) in packages.items() if path.startswith(directory + "/")]
        if not matches:
            return list(APPS)  # Global rules, backend contracts, unknown/deleted package: conservative.
        changed.update(matches)
    while True:
        consumers = {name for name, (_, dependencies) in packages.items() if dependencies & changed}
        if consumers <= changed:
            break
        changed.update(consumers)
    return [app for app in APPS if any(directory == f"frontend/app/{app}" and name in changed
                                     for name, (directory, _) in packages.items())]


def affected(paths, root=ROOT):
    from impact import select_impact
    return select_impact(paths, root=root)["apps"]


def mode(env):
    event, base, head = (env.get(key, "") for key in ("EVENT", "BASE", "HEAD"))
    if event == "pull_request":
        if base.startswith("release/"):
            # Any same-repository source; only unchanged develop content inherits its validation.
            if not env.get("REPOSITORY") or env.get("HEAD_REPOSITORY") != env.get("REPOSITORY"):
                raise ValueError("Release PRs must originate from this repository")
            return "check"
        if base == "main":
            if env.get("HEAD_REPOSITORY") != env.get("REPOSITORY"):
                raise ValueError("Main requires a source branch in this repository")
            if head.startswith("release/"):
                return "promote"
            if head.startswith("hotfix/"):
                return "publish"
            raise ValueError("Main accepts release/ or hotfix/ only")
        if base.startswith("feat/"):
            if not env.get("REPOSITORY") or env.get("HEAD_REPOSITORY") != env.get("REPOSITORY"):
                raise ValueError("Stacked feature PRs must originate from this repository")
            return "check"  # Same gates; no publication or promotion from a feature branch.
        if base != "develop" and not base.startswith("release/"):
            raise ValueError("Unsupported PR target")
        return "check"
    if event in ("push", "workflow_dispatch") and env.get("REF", "").startswith("refs/heads/release/"):
        return "publish"
    if event == "workflow_dispatch":
        return "check"
    raise ValueError("Unsupported frontend CI event")


def inherits_develop_validation(env, cwd=ROOT):
    """Only a push inherits here; a dispatch always runs the frontend checks."""
    return shared.inherits_develop_validation(env, ("push",), cwd)

