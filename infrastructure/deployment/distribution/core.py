"""Distribution policy and immutable artifact transport; no app business logic."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.parse

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import http_client  # noqa: E402
from lib.versions import version  # noqa: E402

APPS = ("extension", "android", "ios")
FASTLANE_VERSION = "2.241.1"


def require(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise ValueError(f"Missing configuration: {name}")
    return value


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def identity(app, root=Path("."), build=None):
    """Version and build of an app from source; Android's build is the run number of the building CI run.

    Android's versionCode is not in the source (`app.json` keeps only a local development default): Prod seal
    passes its own run number, CD passes the number recorded in the sealed manifest.
    """
    directory = "extension" if app == "extension" else "mobile"
    package = json.loads((root / f"frontend/app/{directory}/package.json").read_text())
    result = {"app": app, "version": package["version"], "build": package["version"]}
    version(result["version"])
    if app != "extension":
        expo = json.loads((root / "frontend/app/mobile/app.json").read_text())["expo"]
        if expo["version"] != result["version"]:
            raise ValueError("Mobile manifest versions disagree")
        if app == "android":
            result["build"] = android_version_code(build)
        else:
            result["build"] = str(expo["ios"]["buildNumber"])
        if not result["build"].isdigit() or int(result["build"]) <= 0:
            raise ValueError("Native build number must be positive")
    result["key"] = result["version"] + "-" + result["build"]
    return result


def android_version_code(run_number):
    """Play versionCode of a build: the Gitea run number of the CI run that builds it.

    Run numbers are repository-wide and strictly increasing, so every build, staging or production, rises past
    all earlier ones on every Play track. Google Play accepts at most 2100000000.
    """
    if not isinstance(run_number, str) or not re.fullmatch(r"[1-9][0-9]{0,9}", run_number) or int(run_number) > 2100000000:
        raise ValueError("Android versionCode needs the CI run number, an integer from 1 to 2100000000")
    return run_number


def source_fingerprint(app, version_string=None):
    """Hash of the app source and the inputs that decide what a release is.

    The iOS release also covers its store release note, so that note is part of the manifest the seal hashes: a
    different note is a different release.
    """
    directory = "extension" if app == "extension" else "mobile"
    paths = [f"frontend/app/{directory}", "frontend/packages", "frontend/pnpm-lock.yaml",
             "frontend/package.json", "frontend/pnpm-workspace.yaml", "frontend/tooling/build",
             "infrastructure/deployment/distribution/build.py"]
    if app == "ios":
        version(version_string or "")
        paths.append(f"infrastructure/deployment/distribution/release-notes/{version_string}.txt")
    # Conservative: shared runtime or build input changes require a new version.
    # Excludes docs/tests; deletion is reflected by the remaining Git tree.
    entries = git("ls-tree", "-r", "HEAD", "--", *paths).splitlines()
    entries = [row for row in entries if not re.search(r"(?:\.md$|\.(?:test|spec)\.[^/]+$)", row)]
    return hashlib.sha256("\n".join(entries).encode()).hexdigest()


def decision(current, previous):
    if previous is None:
        return "deliver"
    if current["app"] != previous["app"]:
        raise ValueError("Distribution ledger app mismatch")
    if version(current["version"]) < version(previous["version"]):
        raise ValueError("Refusing version downgrade")
    if current["key"] == previous["key"]:
        if current["fingerprint"] != previous["fingerprint"]:
            raise ValueError("Runtime changed without a new app version/build")
        return "already-uploaded"
    if current["app"] != "extension" and int(current["build"]) <= int(previous["build"]):
        raise ValueError("Native build number must increase")
    return "deliver"


class Api:
    def __init__(self, base, token):
        self.base = base.rstrip("/")
        self.token = token

    def request(self, path, method="GET", data=None, content_type="application/json", missing=False, registry=False):
        base = self.base
        if registry:
            if not base.endswith("/api/v1"):
                raise ValueError("Expected a Gitea REST API base for package transport")
            # Generic file bytes use /api/packages; package metadata stays under /api/v1/packages.
            base = base.removesuffix("/v1")
        url = base + path
        try:
            return http_client.request(url, method=method, data=data, timeout=120, redirects=http_client.REFUSED,
                                       headers={**http_client.token_headers(self.token), "Content-Type": content_type})
        except urllib.error.HTTPError as error:
            if missing and error.code == 404:
                return None
            # Never log server bodies, request headers or credential-bearing URLs.
            raise RuntimeError(f"Gitea operation failed (HTTP {error.code})") from None

    def json(self, path):
        return json.loads(self.request(path))


class Ledger:
    def __init__(self, api, owner, app):
        self.api, self.app = api, app
        self.owner = urllib.parse.quote(owner, safe="")
        self.name = "stayflow-distribution-" + app

    def path(self, key, name):
        if not re.fullmatch(r"[a-zA-Z0-9_.-]+", key + name):
            raise ValueError("Unsafe artifact key")
        return f"/packages/{self.owner}/generic/{self.name}/{key}/{name}"

    def read(self, key, name):
        return self.api.request(self.path(key, name), missing=True, registry=True)

    def put(self, key, name, value):
        existing = self.read(key, name)
        if existing is not None:
            if existing != value:
                raise ValueError("Immutable artifact collision")
            return
        self.api.request(self.path(key, name), "PUT", value, "application/octet-stream", registry=True)
        if self.read(key, name) != value:
            raise ValueError("Artifact readback mismatch")

    def previous(self):
        receipts = []
        page = 1
        while True:
            rows = self.api.json(f"/packages/{self.owner}?type=generic&q={self.name}&page={page}&limit=100")
            for row in rows:
                if row["name"] == self.name:
                    raw = self.read(row["version"], "receipt.json")
                    if raw:
                        receipts.append(json.loads(raw))
            if len(rows) < 100:
                break
            page += 1
        return max(receipts, key=lambda r: (version(r["version"]), int(r["build"]) if self.app != "extension" else 0), default=None)


def encode(value):
    return (json.dumps(value, sort_keys=True, indent=2) + "\n").encode()


def verify_gate(api, repository, sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Invalid source SHA")
    commit = api.json(f"/repos/{repository}/git/commits/{sha}")
    tree = git("rev-parse", sha + "^{tree}")
    candidates = [sha]
    # main merge commits may have no PR status. Reuse only an identical tree.
    for parent in commit.get("parents", []):
        parent_sha = parent["sha"]
        if not re.fullmatch(r"[0-9a-f]{40}", parent_sha):
            raise ValueError("Invalid parent SHA")
        # Gitea's commit.tree.sha may alias the commit SHA. Compare actual Git
        # tree objects from the full checkout, never this API presentation field.
        if git("rev-parse", parent_sha + "^{tree}") == tree:
            candidates.append(parent_sha)
    for candidate in candidates:
        latest = {}
        page = 1
        while True:
            statuses = api.json(f"/repos/{repository}/commits/{candidate}/statuses?page={page}&limit=100")
            for status in statuses:
                # Gitea adds empty-target skipped statuses for unrelated workflow
                # events on an existing commit, hiding its completed CI jobs in
                # the combined endpoint. Actual job results remain authoritative.
                if status["status"] == "skipped" and not status.get("target_url"):
                    continue
                latest.setdefault(status["context"], status["status"])
            # Gitea may cap page size below the requested limit.
            if not statuses:
                break
            page += 1
        gates = {name: state for name, state in latest.items()
                 if re.fullmatch(r"CI (Backend|Frontend) / (Backend|Frontend) merge gate \((push|pull_request)\)", name)}
        if (any(name.startswith("CI Backend /") for name in gates)
                and any(name.startswith("CI Frontend /") for name in gates)
                and all(state == "success" for state in gates.values())):
            return candidate
    raise ValueError("No successful backend/frontend merge gates for this exact tree")
