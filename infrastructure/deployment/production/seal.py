#!/usr/bin/env python3
"""Production seal: the one write-once record of what a release tree ships to production.

    seal.py precondition              # Prod seal, release/vX.Y.Z head: store release note present, tree == last staged rc
    seal.py write                     # Prod seal: stayflow-prod-seal/<tree>/seal.json, then tag vX.Y.Z-prod.N
    seal.py resolve [--verify-images] # CD on main: the seal of main's tree, or stop every CD job

Nothing is built on main. Prod seal reuses the staged rc's images (backend pin, frontend release
manifest of the rc commit) and records the prod app files that infrastructure/deployment/distribution/run.py
built into the write-once distribution ledger. Main finds the seal by its git TREE: a release
merged into main keeps the release head's tree, so the merge commit needs no seal of its own.
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import evidence as shared, http_client, outputs as workflow_outputs, pin  # noqa: E402
from lib.gitea import Packages, registry_auth  # noqa: E402
from lib.ledger import APP_FILES, text, validate_app  # noqa: E402
from lib.release_notes import release_note  # noqa: E402
from lib.versions import RC_TAG, RELEASE_REF, RELEASE_VERSION  # noqa: E402

SCHEMA = 1
HEX40, HEX64 = shared.HEX40, shared.HEX64
VERSION = RELEASE_VERSION


def fail(message):
    raise ValueError(message)


# Transport: authenticated Generic Package files (same credentials as the CI records). 30 s, at most 1 MiB.

def packages(url):
    return Packages(url, registry_auth(), timeout=30, limit=http_client.MIB)


def seal_files():
    return packages(os.environ["SEAL_URL"])


def read_seal(tree):
    try:
        return json.loads(seal_files().get(tree, "seal.json"))
    except HTTPError as error:
        if error.code == 404:
            return None
        raise


def put_seal(seal):
    """Write-once: an existing seal for the tree wins and is returned instead."""
    try:
        seal_files().put(seal["tree"], "seal.json", json.dumps(seal, sort_keys=True, indent=2).encode())
    except HTTPError as error:
        if error.code != 409:
            raise
        print("::warning::A seal already exists for this tree; keeping the first one")
    return read_seal(seal["tree"])


def frontend_manifest(sha, tree):
    """The release CI manifest of the rc commit: the exact PWA/Console images staging ran."""
    try:
        manifest = json.loads(packages(os.environ["RELEASE_FRONTEND_URL"]).get(sha, "manifest.json"))
    except HTTPError as error:
        if error.code == 404:
            fail(f"No frontend release manifest for rc commit {sha}: run release CI for it, stage the rc, then retry")
        raise
    if not isinstance(manifest, dict) or manifest.get("schema") != 1 or manifest.get("sha") != sha \
            or manifest.get("tree") != tree:
        fail("Frontend release manifest does not name the rc commit and tree")
    return {name: check_image(manifest.get(name + "_image"), name) for name in ("pwa", "console")}


# Validation

def image_prefix(name):
    if name == "backend":
        return os.environ["IMAGE_REPOSITORY"] + "@sha256:"
    return f'{os.environ["FE_IMAGE_PREFIX"]}-{name}@sha256:'


def check_image(image, name):
    prefix = image_prefix(name)
    if not shared.immutable_image(image, prefix):
        fail(f"{name} image must be an immutable {prefix}<digest>, got {image!r}")
    return image


def validate_seal(seal, tree):
    if not isinstance(seal, dict) or seal.get("schema") != SCHEMA or seal.get("tree") != tree:
        fail("Seal schema or tree mismatch")
    if seal.get("repository") != os.environ["REPOSITORY"]:
        fail("Seal belongs to another repository")
    version = text(seal.get("version"))
    if not VERSION.fullmatch(version) or seal.get("release_branch") != "release/v" + version:
        fail("Seal has no valid release version")
    if not re.fullmatch(re.escape(f"v{version}-prod.") + r"[1-9]\d*", text(seal.get("prod_tag"))):
        fail("Seal has no valid prod tag")
    match = RC_TAG.fullmatch(text(seal.get("rc_tag")))
    if not match or ".".join(match.groups()[:3]) != version:
        fail("Seal rc tag does not belong to its version")
    for field in ("release_sha", "rc_sha"):
        if not HEX40.fullmatch(text(seal.get(field))):
            fail(f"Seal has no valid {field}")
    images = seal.get("images")
    if not isinstance(images, dict) or set(images) != {"backend", "pwa", "console"}:
        fail("Seal must list the backend, pwa and console images")
    for name, image in images.items():
        check_image(image, name)
    apps = seal.get("apps")
    if not isinstance(apps, dict) or set(apps) != set(APP_FILES):
        fail("Seal must list extension, android and ios")
    for app in ("extension", "android"):
        validate_app(app, apps[app])
    warnings = seal.get("warnings")
    if not isinstance(warnings, list) or not all(isinstance(item, str) for item in warnings):
        fail("Seal warnings must be a list of strings")
    if apps["ios"] is None:
        if not any(item.startswith("IPA") for item in warnings):
            fail("A seal without IPA requires an IPA warning")
    else:
        validate_app("ios", apps["ios"])
    return seal


# Prod seal

def _git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def release_version(ref):
    match = RELEASE_REF.fullmatch(ref or "")
    if not match:
        fail("Prod seal chỉ chạy trên nhánh release/vX.Y.Z (ref hiện tại: " + (ref or "?") + ")")
    return match.group(1)


def next_prod_tag(version, tags):
    numbers = [int(match.group(1)) for tag in tags
               if (match := re.fullmatch(re.escape(f"v{version}-prod.") + r"([1-9]\d*)", tag))]
    return f"v{version}-prod.{max(numbers, default=0) + 1}"


def precondition(env=os.environ, git=None):
    """Refuse unless the release has its store release note and its head's tree is the last staged rc's; collect the images it ran."""
    git = git or _git
    version = release_version(env.get("GITHUB_REF"))
    # The store release note is written in the release-prep step; no store or registry is asked without it.
    release_note(version)
    head, tree = git("rev-parse", "HEAD"), git("rev-parse", "HEAD^{tree}")
    if head != env.get("GITHUB_SHA"):
        fail("Checkout does not match the dispatched release head")
    rc_tag, staged = pin.resolve(env)
    match = RC_TAG.fullmatch(rc_tag)
    if ".".join(match.groups()[:3]) != version:
        fail(f"Last staged rc {rc_tag} is not a {version} rc: tag and stage v{version}-rc.N from this head")
    images = {"backend": check_image(staged["image"], "backend"), **frontend_manifest(staged["source_sha"], tree)}
    for name in ("pwa", "console"):
        pin.verify_image(images[name], env)
    existing = read_seal(tree)
    if existing is not None:
        validate_seal(existing, tree)
        if existing["images"] != images or existing["rc_tag"] != rc_tag:
            fail("A different seal already exists for this tree; it is write-once")
        print(f"Tree {tree} is already sealed as {existing['prod_tag']}; nothing is rebuilt")
    prod_tag = existing["prod_tag"] if existing else next_prod_tag(version, git("tag", "--list", f"v{version}-prod.*").split())
    return {"version": version, "tree": tree, "release_sha": head, "rc_tag": rc_tag, "rc_sha": staged["source_sha"],
            "images": images, "prod_tag": prod_tag, "sealed": existing is not None,
            "backend_ci_run_url": staged["ci_run_url"], "staging_run_url": staged["staging_run_url"]}


def ipa_warning(env):
    if env.get("IOS_ENABLED") == "false":
        return "IPA not built: PROD_SEAL_IOS_ENABLED=false"
    return f"IPA build {env.get('IOS_OUTCOME') or env.get('IOS_RESULT') or 'missing'}; sealed without IPA ({env.get('RUN_URL', '')})"


def compose(release, env):
    """The seal from the precondition and the build jobs. Extension and Android are required."""
    entries = {}
    for app in APP_FILES:
        raw = env.get(app.upper() + "_ENTRY", "")
        entries[app] = validate_app(app, json.loads(raw)) if raw else None
    missing = [app for app in ("extension", "android") if entries[app] is None]
    if missing:
        fail("Required prod builds are missing: " + ", ".join(missing))
    warnings = []
    if entries["ios"] is None:
        warnings.insert(0, ipa_warning(env))
        print(f"::warning::{warnings[0]}")
    seal = {"schema": SCHEMA, "repository": env["REPOSITORY"], "version": release["version"],
            "release_branch": "release/v" + release["version"], "tree": release["tree"],
            "release_sha": release["release_sha"], "rc_tag": release["rc_tag"], "rc_sha": release["rc_sha"],
            "prod_tag": release["prod_tag"], "images": release["images"],
            "apps": {app: {key: value for key, value in entry.items() if key != "state"} if entry else None
                     for app, entry in entries.items()},
            "warnings": warnings, "backend_ci_run_url": release["backend_ci_run_url"],
            "staging_run_url": release["staging_run_url"],
            "frontend_manifest": f"stayflow-release-frontend/{release['rc_sha']}/manifest.json",
            "run_url": env["RUN_URL"], "sealed_at": datetime.now(timezone.utc).isoformat()}
    return validate_seal(seal, release["tree"])


def tag_message(seal):
    lines = [f"StayFlow {seal['prod_tag']}: prod seal {seal['release_branch']} ({seal['rc_tag']})", "",
             f"tree    {seal['tree']}", f"release {seal['release_sha']}", f"rc      {seal['rc_sha']}", ""]
    lines += [f"{name:<9} {image}" for name, image in sorted(seal["images"].items())]
    for app, entry in sorted(seal["apps"].items()):
        if entry is None:
            lines.append(f"{app:<9} (none)")
            continue
        for name, digest in sorted(entry["files"].items()):
            lines.append(f"{app:<9} {name} sha256:{digest} ({entry['ledger']})")
    lines += ["", *("warning: " + item for item in seal["warnings"]),
              f"seal: stayflow-prod-seal/{seal['tree']}/seal.json", f"run: {seal['run_url']}"]
    return "\n".join(lines) + "\n"


def gitea(method, path, body=None, env=os.environ):
    token = env.get("GITEA_RELEASE_TOKEN", "")
    if not token:
        fail("Missing configuration: GITEA_RELEASE_TOKEN")
    try:
        return json.loads(http_client.request(
            env["GITHUB_API_URL"].rstrip("/") + path, method=method, data=None if body is None else json.dumps(body).encode(),
            headers={**http_client.token_headers(token), "Content-Type": "application/json"}, timeout=60,
            limit=http_client.MIB) or b"null")
    except HTTPError as error:
        if error.code == 404 and method == "GET":
            return None
        raise RuntimeError(f"Gitea {method} {path.split('?')[0]} failed (HTTP {error.code})") from None


def ensure_tag(seal, env=os.environ):
    """Readable annotated tag on the release head; an existing tag must already point there."""
    path = f"/repos/{env['REPOSITORY']}/tags/{quote(seal['prod_tag'], safe='')}"
    existing = gitea("GET", path, env=env)
    if existing is None:
        gitea("POST", f"/repos/{env['REPOSITORY']}/tags", {"tag_name": seal["prod_tag"], "target": seal["release_sha"],
                                                         "message": tag_message(seal)}, env=env)
        existing = gitea("GET", path, env=env)
    if not existing or existing.get("commit", {}).get("sha") != seal["release_sha"]:
        fail(f"Tag {seal['prod_tag']} exists on another commit; it must point at {seal['release_sha']}")
    return seal["prod_tag"]


def write(env=os.environ):
    release = json.loads(env["RELEASE"])
    existing = read_seal(release["tree"])
    seal = existing if existing is not None else put_seal(compose(release, env))
    validate_seal(seal, release["tree"])
    if seal["release_sha"] != release["release_sha"] and not release.get("sealed"):
        print(f"::warning::Tree was sealed from {seal['release_sha']}; tagging that commit")
    ensure_tag(seal, env)
    return seal


# CD on main

def resolve(env=os.environ, git=None, verify=False):
    git = git or _git
    tree = git("rev-parse", "HEAD^{tree}")
    seal = read_seal(tree)
    if seal is None:
        fail(f"Chưa có prod seal cho tree này ({tree}). Chạy workflow 'Prod seal' trên nhánh release/vX.Y.Z "
             "(head có tree trùng main) rồi chạy lại CD; main không build và không deploy gì khi chưa có seal.")
    validate_seal(seal, tree)
    if verify:
        for image in seal["images"].values():
            pin.verify_image(image, env)
    return seal


def outputs(**values):
    workflow_outputs.write(**values)


def summary(text):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as target:
            target.write(text)


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    flags = sys.argv[2:]
    try:
        if command == "precondition" and not flags:
            release = precondition()
            outputs(release=json.dumps(release, sort_keys=True, separators=(",", ":")),
                    sealed=str(release["sealed"]).lower(), prod_tag=release["prod_tag"])
            print(json.dumps(release, indent=2, sort_keys=True))
        elif command == "write" and not flags:
            seal = write()
            print(tag_message(seal))
            summary(f"### Prod seal {seal['prod_tag']}\n\n```text\n{tag_message(seal)}```\n")
        elif command == "resolve" and flags in ([], ["--verify-images"]):
            seal = resolve(verify=bool(flags))
            outputs(seal=json.dumps(seal, sort_keys=True, separators=(",", ":")), version=seal["version"],
                    prod_tag=seal["prod_tag"], backend_image=seal["images"]["backend"],
                    pwa_image=seal["images"]["pwa"], console_image=seal["images"]["console"])
            print(f"Main tree {seal['tree']} is sealed as {seal['prod_tag']} ({seal['rc_tag']})")
            for item in seal["warnings"]:
                print(f"::warning::{item}")
        else:
            sys.exit(__doc__)
    except (ValueError, RuntimeError) as error:
        print(f"::error::{error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
