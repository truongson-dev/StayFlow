#!/usr/bin/env python3
"""Store delivery with durable immutable artifact receipts. Builds happen only in Prod seal.

    run.py build <app>      # Prod seal on release/vX.Y.Z: build or restore the prod file, write the ledger
    run.py plan             # CD Distribution on main: enabled store lanes
    run.py upload <app>     # CD Distribution on main: upload exactly the sealed ledger files; never builds
    run.py gitea-release    # CD Distribution on main: Gitea release vX.Y.Z with the sealed files + SHA256SUMS
    run.py notice-plan      # CD iOS Update Notice (scheduled): is an iOS update notice waiting for Apple's release?
    run.py notice           # CD iOS Update Notice (scheduled): send it once the App Store serves the build
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import http_client, outputs  # noqa: E402
from lib.ledger import validate_app  # noqa: E402
from lib.release_notes import release_note  # noqa: E402

from core import APPS, Api, Ledger, decision, encode, git, identity, require, source_fingerprint, verify_gate
from build import verify_aab
from publish import publish
from app_store_release import advance as advance_ios, pending_notice, publish_notice
from extension_release import advance, before_upload, item_name
from release_notice import announce

STORE_CREDENTIALS = {"extension": ["CWS_SERVICE_ACCOUNT_JSON", "CWS_PUBLISHER_ID", "CWS_EXTENSION_ID",
                                   "APP_RELEASE_PUBLISH_TOKEN"],
                     "android": ["PLAY_SERVICE_ACCOUNT_JSON", "ANDROID_SIGNING_SHA256", "APP_RELEASE_PUBLISH_TOKEN"],
                     "ios": ["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY", "APP_RELEASE_PUBLISH_TOKEN"]}
SIGNING_CREDENTIALS = {"extension": [], "android": ["ANDROID_SIGNING_SHA256"],
                       "ios": ["IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64", "IOS_TEAM_ID"]}
# Commands that act on no single app.
APPLESS = ("gitea-release", "notice-plan", "notice")
# Gitea release asset names (CLAUDE.md, Release step 5).
RELEASE_FILES = {"extension": {"extension.zip": "stayflow-extension-v{}.zip"},
                 "android": {"android.apk": "stayflow-v{}.apk", "android.aab": "stayflow-v{}.aab"},
                 "ios": {"ios.ipa": "stayflow-v{}.ipa"}}


def enabled(app):
    """Only the exact string `true` of DISTRIBUTION_<APP>_ENABLED switches a lane on; unset means off."""
    return os.environ.get("DISTRIBUTION_" + app.upper() + "_ENABLED") == "true"


def plan():
    requested = os.environ.get("DISTRIBUTION_PLATFORM", "all") or "all"
    if requested not in (*APPS, "all"):
        raise ValueError("Invalid platform")
    if os.environ.get("GITHUB_REF") != "refs/heads/main":
        raise ValueError("Distribution can only run from main")
    results = {}
    for app in APPS:
        selected = enabled(app) and requested in (app, "all")
        results[app] = "true" if selected else "false"
        print(app + ": " + ("scheduled" if selected else "disabled/not-selected; not published"))
    outputs.write_to(require("GITHUB_OUTPUT"), results)
    return results


def restore(ledger, manifest, output):
    for name, digest in manifest["files"].items():
        if name not in ("extension.zip", "android.apk", "android.aab", "ios.ipa"):
            raise ValueError("Invalid artifact filename")
        content = ledger.read(manifest["key"], name)
        if content is None or hashlib.sha256(content).hexdigest() != digest:
            raise ValueError("Cached artifact missing/corrupt; refusing a silent rebuild")
        (output / name).write_bytes(content)


def checkout():
    sha = git("rev-parse", "HEAD")
    if sha != require("GITHUB_SHA"):
        raise ValueError("Checkout does not match workflow commit")
    repository = require("GITHUB_REPOSITORY")
    if repository != "PhucBruh/stayflow":
        raise ValueError("Unexpected repository")
    return sha, repository, Api(require("GITHUB_API_URL"), require("DISTRIBUTION_GITEA_TOKEN"))


def release_identity(app, sha, sealed=None):
    """Version/build from source plus a fingerprint of the app source and its production configuration.

    Android's build number is the run number of the Prod seal run that built the AAB: Prod seal takes it from
    its own RUN_NUMBER, CD from the sealed manifest (`sealed`) and never recomputes it. The version still comes
    from source and must equal the manifest's.
    """
    build = (sealed["build"] if sealed else require("RUN_NUMBER")) if app == "android" else None
    current = identity(app, build=build)
    config = [require("DISTRIBUTION_API_ORIGIN"), require("DISTRIBUTION_CONFIG_REVISION")]
    if app == "android":
        track = require("PLAY_TRACK")
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", track):
            raise ValueError("Invalid Google Play track")
        current["track"] = track
        config.append(track)
    config_digest = hashlib.sha256("\n".join(config).encode()).hexdigest()
    current.update(source=sha, fingerprint=hashlib.sha256((source_fingerprint(app, current["version"]) + config_digest).encode()).hexdigest())
    return current


def admissible(ledger, current):
    previous = ledger.previous()
    # First activation is an explicit bootstrap, after checking existing store versions. Android's build is the
    # run number of the seal run, unknowable beforehand: its bootstrap names the version only.
    first = current["version"] if current["app"] == "android" else current["key"]
    if previous is None and os.environ.get("DISTRIBUTION_INITIAL_VERSION") != first:
        raise ValueError("First delivery requires INITIAL_VERSION equal to " +
                         ("the version" if current["app"] == "android" else "version-build") + " after checking the store")
    return previous, decision(current, previous)


def write_sums(output, manifest):
    (output / "manifest.json").write_bytes(encode(manifest))
    (output / "SHA256SUMS").write_text("".join(f"{digest}  {name}\n" for name, digest in manifest["files"].items()))


def prepare(app, output):
    """Prod seal: the signed prod file for this release head, written once to the ledger. No store call."""
    if not os.environ.get("GITHUB_REF", "").startswith("refs/heads/release/"):
        raise ValueError("Prod app builds run only in Prod seal on a release/** branch")
    sha, repository, api = checkout()
    evidence = verify_gate(api, repository, sha)
    current = release_identity(app, sha)
    ledger = Ledger(api, repository.split("/")[0], app)
    # Fail before compiling anything the store would refuse (downgrade, unchanged build number, no bump).
    _, state = admissible(ledger, current)
    raw = ledger.read(current["key"], "manifest.json")
    if raw:
        manifest = json.loads(raw)
        for field in ("app", "key", "version", "build", "fingerprint"):
            if manifest[field] != current[field]:
                raise ValueError("Existing release identity does not match source/configuration")
        restore(ledger, manifest, output)
    else:
        for name in SIGNING_CREDENTIALS[app]:
            require(name)
        from build import build  # Prod seal only: the upload path on main never loads the compiler step
        names = build(app, output, current)
        manifest = {**current, "verified_ci_commit": evidence,
                    "files": {name: hashlib.sha256((output / name).read_bytes()).hexdigest() for name in names}}
        # Manifest is the commit marker: files must be persisted and verified first.
        for name in names:
            ledger.put(current["key"], name, (output / name).read_bytes())
        ledger.put(current["key"], "manifest.json", encode(manifest))
        raw = encode(manifest)
    write_sums(output, manifest)
    entry = validate_app(app, {"app": app, "key": manifest["key"], "version": manifest["version"],
                               "build": manifest["build"], "ledger": f"{ledger.name}/{manifest['key']}",
                               "manifest_sha256": hashlib.sha256(raw).hexdigest(), "files": manifest["files"]})
    outputs.write_to(require("GITHUB_OUTPUT"), {"entry": json.dumps(entry, sort_keys=True, separators=(",", ":"))})
    return {**entry, "state": "sealable-" + state}


def sealed(seal, sha):
    """The seal job's output for main: same tree as this checkout, valid for every lane."""
    if not isinstance(seal, dict) or seal.get("schema") != 1 or seal.get("tree") != git("rev-parse", sha + "^{tree}"):
        raise ValueError("Seal does not belong to this main tree; run CD only after Prod seal")
    return seal


def sealed_manifest(ledger, entry):
    raw = ledger.read(entry["key"], "manifest.json")
    if raw is None or hashlib.sha256(raw).hexdigest() != entry["manifest_sha256"]:
        raise ValueError("Sealed manifest is missing or altered in the ledger; refusing to upload or rebuild")
    manifest = json.loads(raw)
    if manifest.get("files") != entry["files"] or manifest.get("key") != entry["key"]:
        raise ValueError("Ledger manifest does not list the sealed files")
    return manifest


def main_head(api, repository, sha):
    if os.environ.get("GITHUB_REF") != "refs/heads/main":
        raise ValueError("Publishing requires main")
    if api.json(f"/repos/{repository}/branches/main")["commit"]["id"] != sha:
        raise ValueError("Main advanced; deliver from the latest main instead")


def deliver(app, output, seal):
    """Main: upload the sealed bytes from the ledger, verified against the seal; nothing is built here."""
    sha, repository, api = checkout()
    main_head(api, repository, sha)
    entry = sealed(seal, sha)["apps"][app]
    if entry is None:
        warning = next((item for item in seal["warnings"] if item.startswith("IPA")), "not sealed")
        print(f"::warning::{app} is not in the seal ({warning}); nothing uploaded")
        return {"app": app, "state": "not-sealed", "warning": warning}
    validate_app(app, entry)
    ledger = Ledger(api, repository.split("/")[0], app)
    manifest = sealed_manifest(ledger, entry)
    current = release_identity(app, sha, manifest)
    for field in ("app", "key", "version", "build", "fingerprint"):
        if manifest[field] != current[field]:
            raise ValueError("Sealed artifact identity does not match main source/configuration")
    # The App Store release note is read before anything reaches a store: a release without one never starts.
    note = release_note(current["version"]) if app == "ios" else None
    previous, state = admissible(ledger, current)
    if state == "already-uploaded":
        if app == "extension":
            # A rerun after a failed submit or notice: Chrome is read before any resend, the notice is idempotent.
            return {**advance(ledger, previous), "notice": announce(app, previous)}
        if app == "ios":
            # A rerun after a failed wait, submission or release: every App Store step is read first and skipped if done.
            for name in STORE_CREDENTIALS[app]:
                require(name)
            return {**previous, **advance_ios(ledger, previous, note)}
        # A rerun after a failed notice (or, for iOS, after Apple released the build): the backend keeps the same
        # build unchanged, so announcing again is safe. iOS announces only once the App Store serves the build.
        return {**current, "state": "already-uploaded", "receipt": previous, "notice": announce(app, previous)}
    if app == "extension":
        before_upload(current["version"])
    for name in STORE_CREDENTIALS[app]:
        require(name)
    restore(ledger, manifest, output)
    if app == "android":
        # The sealed number is only trusted after the bytes carry it: package, versionCode, versionName, signing key.
        verify_aab(output / "android.aab", current, {key: value for key, value in os.environ.items()
                   if not key.startswith(("DISTRIBUTION_", "PLAY_", "GITHUB_TOKEN", "ACTIONS_RUNTIME_TOKEN"))})
    write_sums(output, manifest)
    attempt = encode({"manifest_sha256": hashlib.sha256(encode(manifest)).hexdigest()})
    prior_attempt = ledger.read(current["key"], "upload-attempt.json")
    if prior_attempt:
        if prior_attempt != attempt:
            raise ValueError("Attempt identity mismatch")
        if os.environ.get("DISTRIBUTION_RETRY_ACK") != json.loads(attempt)["manifest_sha256"]:
            raise ValueError("Previous upload outcome is uncertain. Check the store, then acknowledge this manifest hash via manual dispatch")
    ledger.put(current["key"], "upload-attempt.json", attempt)
    state = publish(app, output, manifest)
    receipt = {**manifest, "state": state}
    if app == "extension":
        receipt["chrome_item"] = item_name()
    ledger.put(current["key"], "receipt.json", encode(receipt))
    if app == "extension":
        # Chrome review can follow; the store delivers to installs once published and the notice says so meanwhile.
        return {**advance(ledger, receipt), "notice": announce(app, receipt)}
    if app == "ios":
        # The IPA is at Apple and its receipt is durable: processing, review submission and the notice follow.
        return {**receipt, **advance_ios(ledger, receipt, note)}
    # Only after the store holds the build and its receipt is durable do installed apps hear about it.
    return {**receipt, "notice": announce(app, receipt)}


# Gitea release: the documented asset set, from sealed ledger bytes only

def release_assets(api, owner, seal):
    files, warnings = {}, []
    for app, names in RELEASE_FILES.items():
        entry = seal["apps"][app]
        if entry is None:
            warnings.append(f"Gitea release chưa đủ bộ, thiếu file {app}: " +
                            next((item for item in seal["warnings"] if item.startswith("IPA")), "not sealed"))
            continue
        ledger = Ledger(api, owner, app)
        sealed_manifest(ledger, validate_app(app, entry))
        for source, target in names.items():
            content = ledger.read(entry["key"], source)
            if content is None or hashlib.sha256(content).hexdigest() != entry["files"][source]:
                raise ValueError(f"Sealed {source} is missing or altered in the ledger")
            files[target.format(seal["version"])] = content
    files["SHA256SUMS"] = "".join(f"{hashlib.sha256(files[name]).hexdigest()}  {name}\n"
                                  for name in sorted(files)).encode()
    return files, warnings


def download(base, url, token):
    """Asset bytes from this Gitea server only, with the token, never following redirects."""
    root = base.removesuffix("/api/v1")
    if not url.startswith(root + "/"):
        raise ValueError("Release asset is served from another origin")
    return http_client.request(url, headers=http_client.token_headers(token), timeout=300, redirects=http_client.REFUSED)


def gitea_release(output, seal):
    sha, repository, reader = checkout()
    main_head(reader, repository, sha)
    sealed(seal, sha)
    tag = "v" + seal["version"]
    files, warnings = release_assets(reader, repository.split("/")[0], seal)
    token = require("GITEA_RELEASE_TOKEN")
    writer = Api(require("GITHUB_API_URL"), token)
    existing = writer.request(f"/repos/{repository}/tags/{tag}", missing=True)
    if existing is None:
        writer.request(f"/repos/{repository}/tags", "POST", encode({
            "tag_name": tag, "target": sha,
            "message": f"StayFlow {tag}\n\nSealed by {seal['prod_tag']} (tree {seal['tree']}).\n"}))
        existing = writer.request(f"/repos/{repository}/tags/{tag}")
    if json.loads(existing)["commit"]["sha"] != sha:
        raise ValueError(f"Tag {tag} exists on another commit than main {sha}")
    raw = writer.request(f"/repos/{repository}/releases/tags/{tag}", missing=True)
    release = json.loads(raw) if raw else json.loads(writer.request(f"/repos/{repository}/releases", "POST", encode({
        "tag_name": tag, "name": tag, "draft": False, "prerelease": False,
        "body": f"StayFlow {tag}. Seal `{seal['prod_tag']}`, rc `{seal['rc_tag']}`, tree `{seal['tree']}`.\n"
                "Files are the sealed production builds; verify with `sha256sum -c SHA256SUMS`.\n"})))
    present = {asset["name"]: asset for asset in release.get("assets", [])}
    for name, content in files.items():
        if name in present:
            continue
        boundary = uuid.uuid4().hex
        body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"attachment\"; filename=\"{name}\"\r\n"
                "Content-Type: application/octet-stream\r\n\r\n").encode() + content + f"\r\n--{boundary}--\r\n".encode()
        writer.request(f"/repos/{repository}/releases/{release['id']}/assets?name={name}", "POST", body,
                       "multipart/form-data; boundary=" + boundary)
    # Read back like `sha256sum -c`: every asset, including ones uploaded earlier, must be the sealed bytes.
    release = json.loads(writer.request(f"/repos/{repository}/releases/{release['id']}"))
    present = {asset["name"]: asset for asset in release.get("assets", [])}
    for name, content in files.items():
        if name not in present or download(writer.base, present[name]["browser_download_url"], token) != content:
            raise ValueError(f"Release asset {name} is missing or differs from the sealed file")
    (output / "SHA256SUMS").write_bytes(files["SHA256SUMS"])
    for warning in warnings:
        print(f"::warning::{warning}")
    return {"app": "gitea-release", "tag": tag, "state": "released-incomplete" if warnings else "released",
            "files": {name: hashlib.sha256(content).hexdigest() for name, content in files.items()},
            "warnings": warnings}


# Scheduled iOS update notice: Apple releases the build on its own after review, so a timer announces it.

def notice_ledger():
    repository = require("GITHUB_REPOSITORY")
    if repository != "PhucBruh/stayflow":
        raise ValueError("Unexpected repository")
    return Ledger(Api(require("GITHUB_API_URL"), require("DISTRIBUTION_GITEA_TOKEN")), repository.split("/")[0], "ios")


def notice_plan():
    """Whether an iOS update notice waits for Apple's release. Reads the ledger only: no store call, no write."""
    pending = False
    if not enabled("ios"):
        state = "disabled"
    else:
        pending = pending_notice(notice_ledger()) is not None
        state = "pending" if pending else "nothing-pending"
    print("ios update notice: " + state)
    outputs.write_to(require("GITHUB_OUTPUT"), {"pending": pending})
    return {"app": "ios-notice", "state": state}


def notice():
    """Send the iOS update notice if the newest submitted build is released; red if Apple needs the developer."""
    if not enabled("ios"):
        return {"app": "ios-notice", "state": "disabled"}
    ledger = notice_ledger()
    receipt = pending_notice(ledger)
    if receipt is None:
        return {"app": "ios-notice", "state": "nothing-pending"}
    for name in STORE_CREDENTIALS["ios"]:
        require(name)
    return {**receipt, **publish_notice(ledger, receipt)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=("plan", "build", "upload", "gitea-release", "notice-plan", "notice"))
    parser.add_argument("app", nargs="?", choices=APPS)
    args = parser.parse_args()
    if args.command == "plan":
        plan()
        return
    if (args.command in APPLESS) != (args.app is None):
        parser.error("build/upload need an app; " + ", ".join(APPLESS) + " take none")
    name = args.app or {"gitea-release": "gitea-release", "notice-plan": "ios-notice", "notice": "ios-notice"}[args.command]
    output = Path("distribution-results") / name
    output.mkdir(parents=True, exist_ok=True)
    # Reject stale local outputs. Actions runners must use a clean checkout.
    if any(output.iterdir()):
        raise ValueError("Distribution output directory must be empty")
    try:
        if args.command == "build":
            result = prepare(args.app, output.resolve())
        elif args.command == "notice-plan":
            result = notice_plan()
        elif args.command == "notice":
            result = notice()
        else:
            seal = json.loads(require("DISTRIBUTION_SEAL_JSON"))
            result = (deliver(args.app, output.resolve(), seal) if args.command == "upload"
                      else gitea_release(output.resolve(), seal))
        (output / "result.json").write_bytes(encode(result))
        print(name + ": " + result["state"])
    except Exception as error:
        # Values supplied by API/JSON may contain secrets. Record only exception type.
        (output / "result.json").write_bytes(encode({"app": name, "state": "failed", "error_type": type(error).__name__}))
        if isinstance(error, (ValueError, RuntimeError)):
            print(str(error), file=sys.stderr)
        else:
            print(type(error).__name__ + ": distribution failed; credentials omitted", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
