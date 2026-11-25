"""Fetch the immutable frontend release of a tag; staging never builds the web images or the apps.

    python3 -I -B fetch-release.py <tag checkout> <out dir>

Release CI publishes Generic Package `stayflow-release-frontend/<commit sha>/` with manifest.json:

    {"schema": 1, "sha": "<40 hex>", "tree": "<40 hex>",
     "pwa_image": "<repo>@sha256:<64 hex>", "console_image": "<repo>@sha256:<64 hex>",
     "extension": {"file": "extension.zip", "sha256": "<64 hex>"},
     "ipa": {"fingerprint": "<64 hex>", "sha256": "<64 hex>", "build_number": "<N-1>.<run>"},
     "testflight": {"build_number": "<N-1>.<run>", "uploaded_at": "<iso>"},
     "aab": {"fingerprint": "<64 hex>", "sha256": "<64 hex>", "version_code": "<run number>"},
     "play_internal": {"version_code": "<run number>", "uploaded_at": "<iso>"}}

and the extension zip beside it in the same package version. The manifest must name the
tag's own commit and tree. Every download is checked against its sha256; the extension zip must
be flat (manifest.json at the zip root) so QA can unzip and "Load unpacked" it directly. The
App Store signed IPA and the signed AAB are never downloads: iOS installs from TestFlight and Android
from Google Play internal testing; their build numbers only reach the job output. Release CI
publishes a manifest only after both store builds are delivered, so a manifest without the TestFlight or the Google
Play build is refused and the rc is not deployed.

Env: RELEASE_FRONTEND_URL (package root), REGISTRY_USER/REGISTRY_TOKEN, STAGING_TAG,
optional REGISTRY (images must live there). Writes pwa_image, console_image, ios and android (job summary) and
ios_build, android_build, extension_build (the builds staging announces to installed apps; the extension's is the
`version` of the zip's own manifest.json) to GITHUB_OUTPUT, and the extension zip into <out dir>.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError, URLError
import zipfile

# -I drops the script's own directory from sys.path, so the shared CI code is named explicitly.
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import gitea, http_client, outputs  # noqa: E402
from lib.evidence import HEX40, HEX64  # noqa: E402
from lib.versions import RC_TAG_BOUNDED, STAGING_BUILD, VERSION_CODE  # noqa: E402

DIGEST_REF = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9./:_-]*@sha256:[0-9a-f]{64}")
FILE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,120}")
EXTENSION_BUILD = re.compile(r"[0-9]{1,5}(\.[0-9]{1,5}){2,3}")


def fail(message):
    sys.exit("Staging release fetch: " + message)


def git(source, *args):
    return subprocess.check_output(["git", *args], cwd=source, text=True).strip()


def anonymous_or_basic():
    """Basic auth when both registry credentials are set, otherwise an anonymous request."""
    user, token = os.environ.get("REGISTRY_USER", ""), os.environ.get("REGISTRY_TOKEN", "")
    return http_client.basic_headers(user, token) if user and token else {}


def packages(root):
    """60 s, manifest read at most 1 MiB, redirects followed."""
    return gitea.Packages(root, anonymous_or_basic, timeout=60, limit=http_client.MIB)


def manifest_for(root, sha):
    url = f"{root}/{sha}/manifest.json"
    try:
        return json.loads(packages(root).get(sha, "manifest.json"))
    except HTTPError as error:
        if error.code == 404:
            fail(f"no release manifest for commit {sha} ({url}). Run release CI for this commit "
                 "(it builds the PWA/console images, the extension and the store builds), then rerun Staging.")
        fail(f"{url} returned HTTP {error.code}")
    except (URLError, ValueError) as error:
        fail(f"cannot read {url}: {error}")


def check_image(manifest, key, registry):
    ref = manifest.get(key)
    if not isinstance(ref, str) or not DIGEST_REF.fullmatch(ref):
        fail(f"{key} must be an immutable <repo>@sha256:<digest>, got {ref!r}")
    if registry and not ref.startswith(registry + "/"):
        fail(f"{key} must come from {registry}, got {ref}")
    return ref


def check_file(manifest, key):
    entry = manifest.get(key)
    if not isinstance(entry, dict):
        fail(f"manifest has no {key}; release CI must publish it")
    name, digest = entry.get("file"), entry.get("sha256")
    if not isinstance(name, str) or not FILE_NAME.fullmatch(name) or name == "manifest.json":
        fail(f"{key}.file is not a plain file name: {name!r}")
    if not isinstance(digest, str) or not HEX64.fullmatch(digest):
        fail(f"{key}.sha256 must be 64 lowercase hex")
    return name, digest


def download(root, sha, name, digest, target):
    url = f"{root}/{sha}/{name}"
    partial = target.with_name("." + target.name + ".part")
    try:
        with packages(root).stream(sha, name) as response, partial.open("wb") as out:
            actual = http_client.copy_hashed(response, out)
    except (HTTPError, URLError) as error:
        partial.unlink(missing_ok=True)
        fail(f"cannot download {url}: {error}")
    if actual != digest:
        partial.unlink(missing_ok=True)
        fail(f"{name}: sha256 {actual} does not match the manifest ({digest})")
    partial.replace(target)


def zip_names(path, label):
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
    except zipfile.BadZipFile:
        fail(f"{label} is not a valid zip")
    for name in names:
        if name.startswith("/") or "\\" in name or ".." in name.split("/"):
            fail(f"{label} has an unsafe entry: {name!r}")
    return names


def check_extension(path):
    """Flat zip; returns the build Chrome reports for it, the `version` of its manifest.json."""
    names = zip_names(path, "extension zip")
    if "manifest.json" not in names:
        nested = sorted(name for name in names if name.endswith("/manifest.json"))
        fail("extension zip must be FLAT: manifest.json at the zip root, so unzip gives a folder Chrome can "
             f"'Load unpacked'. Found {nested[:3] or 'no manifest.json'}. Fix the zip step in release CI "
             "(zip the contents of .output/chrome-mv3, not the folder).")
    try:
        with zipfile.ZipFile(path) as archive:
            version = json.loads(archive.read("manifest.json")).get("version")
    except (ValueError, AttributeError):
        fail("extension zip manifest.json is not a JSON object")
    if not isinstance(version, str) or not EXTENSION_BUILD.fullmatch(version):
        fail(f"extension manifest version must look like 0.1.12.3294, got {version!r}")
    return version


def check_store(manifest, reference, confirmed, key, valid, example):
    """The store build testers are pointed at: delivered, well formed and the one the manifest's own build names."""
    delivered = manifest.get(confirmed)
    if not isinstance(delivered, dict):
        fail(f"manifest has no {confirmed}; release CI must deliver the build to its store before staging can deploy")
    value = delivered.get(key)
    if not isinstance(value, str) or not valid(value):
        fail(f"{confirmed}.{key} must look like {example}, got {value!r}")
    if not isinstance(manifest.get(reference), dict) or manifest[reference].get(key) != value:
        fail(f"{confirmed} must name the {key} of the manifest's {reference}")
    return value


def staging_build(value):
    return STAGING_BUILD.fullmatch(value) is not None


def play_version_code(value):
    return VERSION_CODE.fullmatch(value) is not None and int(value) <= 2100000000


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: fetch-release.py <tag checkout> <out dir>")
    source, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2])
    tag = os.environ.get("STAGING_TAG", "")
    if not RC_TAG_BOUNDED.fullmatch(tag):
        fail("STAGING_TAG must look like v0.1.6-rc.1")
    root = os.environ.get("RELEASE_FRONTEND_URL", "").rstrip("/")
    if not root.startswith(("http://", "https://")):
        fail("RELEASE_FRONTEND_URL must be the stayflow-release-frontend package URL")
    sha, tree = git(source, "rev-parse", "HEAD"), git(source, "rev-parse", "HEAD^{tree}")

    manifest = manifest_for(root, sha)
    if not isinstance(manifest, dict) or manifest.get("schema") != 1:
        fail("manifest schema must be 1")
    for key, want in (("sha", sha), ("tree", tree)):
        if manifest.get(key) != want or not HEX40.fullmatch(want):
            fail(f"manifest {key} {manifest.get(key)!r} is not the tag's {key} {want}")
    registry = os.environ.get("REGISTRY", "")
    pwa, console = check_image(manifest, "pwa_image", registry), check_image(manifest, "console_image", registry)
    extension = check_file(manifest, "extension")
    build = check_store(manifest, "ipa", "testflight", "build_number", staging_build, "a staging build like 11.42")
    code = check_store(manifest, "aab", "play_internal", "version_code", play_version_code, "a CI run number")

    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        fail(f"{out} must be empty")
    (name, digest), target = extension, f"stayflow-extension-{tag}.zip"
    download(root, sha, name, digest, out / target)
    print(f"{name} -> {target} (sha256 {digest})")
    extension_build = check_extension(out / target)

    ios = f"TestFlight STAGING build {build}"
    android = f"Google Play internal STAGING versionCode {code}"
    if os.environ.get("GITHUB_OUTPUT"):
        outputs.write(pwa_image=pwa, console_image=console, ios=ios, android=android, ios_build=build,
                      android_build=code, extension_build=extension_build)
    print(f"Release {sha}: pwa {pwa}, console {console}, ios {ios}, android {android}")


if __name__ == "__main__":
    main()
