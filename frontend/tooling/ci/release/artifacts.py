"""Release build lane: per-artifact identity, write-once build records and the commit's release manifest.

Builds are immutable by content, so a verified record is reused regardless of age. Test evidence
(evidence.py, 24 hours) is separate: a build record never proves a test passed.

The staging IPA is App Store signed with the production certificate/profile of com.diid.stayflow and
uploaded to TestFlight; the staging AAB is signed with the production release key of the same application
and uploaded to the Google Play `internal` track. Before uploading, the store is asked whether the build number
already exists (an earlier run may have delivered it and died before recording it): a processed build is recorded
as delivered, a missing one is uploaded. The receipt (`testflight.json`, `play-internal.json`, write-once beside the
build's record) is the only state, so rerunning a red job recovers by itself. Both are required: a build, signing or
upload failure turns the job red, no release manifest is published, and staging does not deploy that commit.
"""
from datetime import datetime, timezone
import hashlib
import importlib
import json
import os
from pathlib import Path, PurePosixPath
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.error import HTTPError
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from policy import ROOT, git  # noqa: E402

sys.path.insert(0, str(ROOT / "infrastructure/ci"))
from lib import evidence as shared, gitea, http_client, outputs  # noqa: E402
from lib.release_sync import require_sync  # noqa: E402
from lib.versions import RC_TAG_ASCII, STAGING_BUILD, VERSION_CODE  # noqa: E402

HERE = Path(__file__).resolve().parent
ARTIFACTS = ("pwa", "console", "extension", "ipa", "aab")
WEB = ("pwa", "console", "extension")  # One Node install builds these together.
PROSE = ("README.md", "AGENTS.md", "CLAUDE.md")
OUTPUT = ROOT / "frontend/test-results/release"
HEX40, HEX64 = shared.HEX40, shared.HEX64
TESTFLIGHT, PLAY_INTERNAL = "testflight.json", "play-internal.json"
# The store lanes. `id` is the store's build identity (checked by `pattern`) in the record, receipt and
# manifest; `note` is the receipt field for what testers see; `keys` are the manifest fields (build reference,
# confirmed upload); `what` names the store in messages.
STORES = {
    "ipa": {"receipt": TESTFLIGHT, "id": "build_number", "pattern": STAGING_BUILD, "note": "changelog",
            "label": "IPA", "what": "TestFlight",
            "keys": ("ipa", "testflight")},
    "aab": {"receipt": PLAY_INTERNAL, "id": "version_code", "pattern": VERSION_CODE,
            "note": "release_name", "label": "AAB", "what": "Google Play internal",
            "keys": ("aab", "play_internal")},
}
MANIFEST_KEYS = {"schema", "sha", "tree", "pwa_image", "console_image", "extension",
                 *(key for info in STORES.values() for key in info["keys"])}
# Apple signing and App Store Connect credentials reach only the signing and upload helpers, never a tool.
APPLE_SECRETS = ("IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64", "ASC_PRIVATE_KEY")
# The release key and Firebase file are the Prod seal's (one JSON secret, infrastructure/deployment/distribution/README.md); only
# these keys leave it, never its production URLs. They reach the build step and are removed before any helper runs.
ANDROID_BUILD_ENV = "DISTRIBUTION_ANDROID_BUILD_ENV_JSON"
ANDROID_SECRETS = ("STAYFLOW_RELEASE_KEYSTORE_BASE64", "STAYFLOW_RELEASE_PROPERTIES_BASE64", "GOOGLE_SERVICES_JSON_BASE64")
DISTRIBUTION = ROOT / "infrastructure/deployment/distribution"


def config():
    return json.loads((HERE / "config.json").read_text())


def release_event(env):
    """Every release event builds: release push/dispatch and PRs into release, inherited or not."""
    event, ref, base = (env.get(key, "") for key in ("EVENT", "REF", "BASE"))
    if event in ("push", "workflow_dispatch"):
        return ref.startswith("refs/heads/release/")
    return event == "pull_request" and base.startswith("release/")


def prose(path):
    parts = PurePosixPath(path).parts
    if "public" in parts:
        return False
    return parts[-1] in PROSE or (len(parts) > 3 and parts[:2] == ("frontend", "app") and parts[3] == "docs")


def inputs(name, settings=None):
    settings = settings or config()
    artifact = settings["artifacts"][name]
    return [*settings["common"], *artifact["inputs"], f"frontend/tooling/ci/release/{artifact['script']}"]


def selected(path, prefixes):
    return not prose(path) and any(path == prefix or prefix.endswith("/") and path.startswith(prefix) for prefix in prefixes)


def values(name, ref, cwd=ROOT, settings=None):
    """Build configuration that is not a whole input file: this artifact's slice only."""
    settings = settings or config()
    artifact = settings["artifacts"][name]
    result = {"schema": settings["schema"], "artifact": name, "env": artifact["env"]}
    if "toolchain" in artifact:
        shared = json.loads(git("show", f"{ref}:frontend/tooling/ci/config.json", cwd=cwd))
        result["toolchain"] = shared[artifact["toolchain"]]
    return result


def fingerprint(name, ref="HEAD", cwd=ROOT, settings=None):
    settings = settings or config()
    prefixes = inputs(name, settings)
    entries = []
    for item in git("ls-tree", "-rz", "--full-tree", ref, cwd=cwd).split(b"\0"):
        if item:
            metadata, path = item.split(b"\t", 1)
            if selected(path.decode(), prefixes):
                entries.append([path.decode(), metadata.decode()])
    if not any(path.startswith(settings["artifacts"][name]["inputs"][0]) for path, _ in entries):
        raise ValueError(f"No {name} inputs found")
    return hashlib.sha256(json.dumps([entries, values(name, ref, cwd, settings)], sort_keys=True).encode()).hexdigest()


def environment(name, fingerprint_value):
    """Exact build inputs; ambient dotenv or production env never reach a release build."""
    env = {**os.environ, **config()["artifacts"][name]["env"], "RELEASE_FINGERPRINT": fingerprint_value,
           "STAYFLOW_BUILD_ENV": "provided", "NEXT_TELEMETRY_DISABLED": "1", "EXPO_NO_DOTENV": "1",
           "EXPO_NO_TELEMETRY": "1"}
    if name == "console":
        env["NEXT_PUBLIC_CLIENT_BUILD"] = fingerprint_value  # Same inputs, same client identity.
    if name == "extension":
        env["STAYFLOW_EXTENSION_BUILD"] = extension_build(os.environ)
    if name == "ipa":
        env["IPA_BUILD_NUMBER"] = ipa_build_number(os.environ)
    if name == "aab":
        env["AAB_VERSION_CODE"] = android_version_code(os.environ)
        env.update(android_credentials(env.pop(ANDROID_BUILD_ENV, "")))
    return env


def ipa_build_number(env, root=None):
    """CFBundleVersion `<N-1>.<run>` for app.json buildNumber N and the repository-wide Gitea run number.

    Apple orders build numbers per component. Production builds are N (Prod seal refuses a build that does
    not increase, infrastructure/deployment/distribution/core.py), so staging builds of a release sit strictly between the
    previous production build (<= N-1) and its next one (N), and rise with every run in between.
    """
    expo = json.loads(((root or ROOT) / "frontend/app/mobile/app.json").read_text())["expo"]
    production, run = str(expo["ios"]["buildNumber"]), env.get("RUN_NUMBER", "")
    if not production.isdigit() or int(production) < 2 or not run.isdigit() or int(run) < 1:
        raise ValueError("Staging IPA needs app.json ios.buildNumber >= 2 and the CI run number")
    return f"{int(production) - 1}.{int(run)}"


def extension_build(env):
    """Fourth part of the staging extension's manifest version `X.Y.Z.<run>` (wxt.config.ts).

    Every rc zip then carries its own, increasing build, which the staging update notice compares (Chrome keeps
    `version_name` X.Y.Z for display). Chrome allows at most 65535 per part. Production keeps X.Y.Z.
    """
    run = env.get("RUN_NUMBER", "")
    if not re.fullmatch(r"[1-9][0-9]{0,4}", run) or int(run) > 65535:
        raise ValueError("Staging extension needs the CI run number, an integer from 1 to 65535 (one Chrome version part)")
    return run


def distribution(module):
    """A module of the distribution folder: the signing and store-upload code this lane builds with.

    The one allowed dependency between the two folders, one way only: the distribution folder never imports this lane.
    """
    if str(DISTRIBUTION) not in sys.path:
        sys.path.insert(0, str(DISTRIBUTION))
    return importlib.import_module(module)


def android_version_code(env):
    """Play versionCode of a staging build: the CI run number, exactly as for production (distribution core.py)."""
    return distribution("core").android_version_code(env.get("RUN_NUMBER", ""))


def android_credentials(raw):
    """The release key and Firebase file out of the Prod seal's build secret; nothing else it holds."""
    try:
        values = json.loads(raw)
    except ValueError:
        values = None
    if not isinstance(values, dict) or any(not isinstance(values.get(key), str) or not values[key].strip() for key in ANDROID_SECRETS):
        raise ValueError(f"{ANDROID_BUILD_ENV} must hold {', '.join(ANDROID_SECRETS)}")
    return {key: values[key] for key in ANDROID_SECRETS}


# Gitea generic packages: records and manifests are small, binaries stream (10 minutes per socket operation).
class Packages:
    def __init__(self, base):
        self.client = gitea.Packages(base, gitea.registry_auth("Package credentials required", unset_is_error=False),
                                     timeout=600, oversize="Oversized package metadata", redirects=False,
                                     credential_free=True, listing={"limit": 4 * http_client.MIB, "oversize": None})

    def get(self, version, name):
        return self.client.get(version, name)

    def json(self, version, name):
        try:
            return json.loads(self.get(version, name))
        except HTTPError as error:
            if error.code == 404:
                return None
            raise

    def listing(self, version):
        """name -> sha256 as computed by Gitea, so reuse never trusts the record's own claim."""
        return {item["name"]: item["sha256"] for item in self.client.files(version)}

    def put(self, version, name, path=None, data=None):
        """Write-once: a 409 is accepted only when the stored bytes have the same SHA-256."""
        digest = sha256(path) if path else hashlib.sha256(data).hexdigest()
        if path:
            with open(path, "rb") as stream:
                self.client.put_once(version, name, stream, size=os.path.getsize(path), digest=digest)
        else:
            self.client.put_once(version, name, data, digest=digest)
        return digest

    def download(self, version, name, target, digest):
        with self.client.stream(version, name) as response, open(target, "wb") as stream:
            actual = http_client.copy_hashed(response, stream)
        if actual != digest:
            target.unlink()
            raise ValueError(f"Downloaded {name} does not match its record")


def builds():
    return Packages(os.environ["FE_BUILD_URL"])


def releases():
    return Packages(os.environ["FE_RELEASE_URL"])


def sha256(path):
    hasher = hashlib.sha256()
    with open(path, "rb") as stream:
        while chunk := stream.read(1024 * 1024):
            hasher.update(chunk)
    return hasher.hexdigest()


def version(name, fingerprint_value):
    return f"{name}-{fingerprint_value}"


def validate_record(record, name, fingerprint_value):
    settings = config()["artifacts"][name]
    if not isinstance(record, dict) or record.get("schema") != 1 or record.get("artifact") != name \
            or record.get("fingerprint") != fingerprint_value or record.get("repository") != os.environ["REPOSITORY"]:
        raise ValueError(f"{name} build record identity mismatch")
    if not HEX40.fullmatch(record.get("source_sha", "")) or not record.get("run_url"):
        raise ValueError(f"{name} build record lacks commit/run identity")
    if "image" in settings:
        prefix = f'{os.environ["FE_IMAGE_PREFIX"]}-{settings["image"]}@sha256:'
        image = record.get("image", "")
        if not shared.immutable_image(image, prefix) or not HEX64.fullmatch(record.get("sbom", "")):
            raise ValueError(f"{name} build record has an invalid image or SBOM")
    else:
        stem, suffix = settings["file"].rsplit(".", 1)
        if not HEX64.fullmatch(record.get("sha256", "")) or record.get("file") != f'{stem}-{record["sha256"][:16]}.{suffix}':
            raise ValueError(f"{name} build record has an invalid file")
    if name == "ipa" and not (isinstance(record.get("build_number"), str) and STAGING_BUILD.fullmatch(record["build_number"])):
        raise ValueError("ipa build record lacks its staging build number")
    if name == "aab":
        try:
            android_version_code({"RUN_NUMBER": record.get("version_code")})
        except ValueError:
            raise ValueError("aab build record lacks its version code") from None
    return record


def verify_stored(record, name, fingerprint_value, listing=None):
    """The stored bytes or registry manifest must exist, not just the record describing them."""
    listing = builds().listing(version(name, fingerprint_value)) if listing is None else listing
    if "image" in record:
        if listing.get(f'sbom-{record["sbom"]}.json') != record["sbom"]:
            raise ValueError(f"{name} SBOM is missing")
        from evidence import verify_images
        verify_images({"images": {name: record["image"]}})
    elif listing.get(record["file"]) != record["sha256"]:
        raise ValueError(f"{name} file is missing or altered")
    return record


def find(name, fingerprint_value):
    """A verified record, or None. Lookup errors rebuild; publication stays write-once."""
    try:
        record = builds().json(version(name, fingerprint_value), "record.json")
        if record is None:
            return None
        return verify_stored(validate_record(record, name, fingerprint_value), name, fingerprint_value)
    except (OSError, ValueError, KeyError, TypeError, HTTPError, subprocess.CalledProcessError) as error:
        print(f"{name}: no reusable build ({type(error).__name__}: {error})")
        return None


def plan(env):
    """Job outputs plus `builds`, the same decision as one value for the merge gate."""
    if env.get("MODE") == "sync":
        require_sync(env)
    if env.get("MODE") == "sync" or not release_event(env):
        result = {"release_build": False, "fingerprints": {}, "build_web": [], "build_ipa": False, "build_aab": False}
    else:
        source = env["SOURCE_SHA"]
        fingerprints = {name: fingerprint(name, source) for name in ARTIFACTS}
        missing = [name for name in ARTIFACTS if find(name, fingerprints[name]) is None]
        for name in ARTIFACTS:
            print(f"{name}: {fingerprints[name]} {'build' if name in missing else 'reuse'}")
        # A stored IPA/AAB without its store receipt still needs its job, for the delivery only.
        upload = {name: name not in missing and upload_state(name, fingerprints[name]) == "pending" for name in STORES}
        for name in STORES:
            if upload[name]:
                print(f'{name}: stored, not delivered to {STORES[name]["what"]} yet')
        result = {"release_build": True, "fingerprints": fingerprints,
                  "build_web": [name for name in WEB if name in missing],
                  "build_ipa": "ipa" in missing or upload["ipa"],
                  "build_aab": "aab" in missing or upload["aab"]}
    return {**result, "builds": {key: value for key, value in result.items() if key != "fingerprints"}}


def expected_fingerprint(name):
    planned = json.loads(os.environ["RELEASE_FINGERPRINTS"])[name]
    if fingerprint(name, os.environ.get("SOURCE_SHA", "HEAD")) != planned:
        raise ValueError(f"{name} inputs differ from the plan")
    return planned


def publish(name):
    """Upload content-addressed bytes, then the record. A concurrent winner's valid record is adopted."""
    settings = config()["artifacts"][name]
    fingerprint_value = expected_fingerprint(name)
    store, package = builds(), version(name, fingerprint_value)
    record = {"schema": 1, "artifact": name, "fingerprint": fingerprint_value, "repository": os.environ["REPOSITORY"],
              "source_sha": os.environ["SOURCE_SHA"], "run_url": os.environ["RUN_URL"],
              "built_at": datetime.now(timezone.utc).isoformat()}
    if "image" in settings:
        reports = ROOT / "frontend/test-results/ci/images"
        record["image"] = (reports / f"{name}.digest").read_text().strip()
        record["sbom"] = sha256(reports / f"{name}-sbom.json")
        if json.loads((reports / f"{name}-sbom.json").read_text()).get("bomFormat") != "CycloneDX":
            raise ValueError(f"{name} SBOM is not CycloneDX")
        store.put(package, f'sbom-{record["sbom"]}.json', reports / f"{name}-sbom.json")
    else:
        path = OUTPUT / settings["file"]
        record["sha256"] = sha256(path)
        if name == "ipa":
            record["build_number"] = ipa_identity(path)["build"]
        if name == "aab":
            record["version_code"] = android_version_code(os.environ)  # verify-aab proved the bundle carries it
        stem, suffix = settings["file"].rsplit(".", 1)
        record["file"] = f'{stem}-{record["sha256"][:16]}.{suffix}'
        store.put(package, record["file"], path)
    validate_record(record, name, fingerprint_value)
    try:
        store.put(package, "record.json", data=json.dumps(record, sort_keys=True).encode())
    except HTTPError as error:
        if error.code != 409:
            raise
        existing = verify_stored(validate_record(store.json(package, "record.json"), name, fingerprint_value),
                                 name, fingerprint_value)
        print(f"{name}: a concurrent build published first; using {existing.get('image') or existing['file']}")
        return existing
    return verify_stored(record, name, fingerprint_value)


def zip_extension(source, target, origin):
    """Store-ready layout: manifest.json at the root. Sorted entries and fixed times keep bytes stable."""
    source, target = Path(source), Path(target)
    if not (source / "manifest.json").is_file():
        raise ValueError("Extension output has no manifest.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(item for item in source.rglob("*") if item.is_file()):
            info = zipfile.ZipInfo(path.relative_to(source).as_posix(), (1980, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, path.read_bytes())
    check_extension(target, origin)


def check_extension(path, origin):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if "manifest.json" not in names or any(name.startswith(("chrome-mv3/", "/")) or ".." in name.split("/") for name in names):
            raise ValueError("Extension zip must be flat with manifest.json at its root")
        manifest = json.loads(archive.read("manifest.json"))
    if manifest.get("host_permissions") != [origin.rstrip("/") + "/*"]:
        raise ValueError("Extension was not built for the staging backend")
    version, name = manifest.get("version"), manifest.get("version_name")
    if (not isinstance(version, str) or not re.fullmatch(r"[0-9]{1,5}(\.[0-9]{1,5}){3}", version)
            or name != version.rsplit(".", 1)[0]):
        raise ValueError("Staging extension needs manifest version X.Y.Z.<run> and version_name X.Y.Z")


def check_mobile(path, name):
    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
    if name == "aab":
        if not {"BundleConfig.pb", "base/manifest/AndroidManifest.xml"} <= names:
            raise ValueError("AAB lacks its bundle config or base manifest")
    elif not any(re.fullmatch(r"Payload/[^/]+\.app/main\.jsbundle", item) for item in names):
        raise ValueError("IPA lacks Payload/<app>.app/main.jsbundle")
    else:
        ipa_identity(path)


def ipa_identity(path):
    """The single app's Info.plist: com.diid.stayflow with a staging build number."""
    with zipfile.ZipFile(path) as archive:
        names = [item for item in archive.namelist() if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", item)]
        if len(names) != 1:
            raise ValueError("IPA must contain exactly one Payload/<app>.app/Info.plist")
        info = plistlib.loads(archive.read(names[0]))
    build = info.get("CFBundleVersion")
    if info.get("CFBundleIdentifier") != "com.diid.stayflow" or not isinstance(build, str) or not STAGING_BUILD.fullmatch(build):
        raise ValueError("IPA is not com.diid.stayflow with a staging build number")
    return {"version": info.get("CFBundleShortVersionString"), "build": build}


def release_files(name, record):
    """Copy a verified build file into the commit's release version under its stable name."""
    settings = config()["artifacts"][name]
    OUTPUT.mkdir(parents=True, exist_ok=True)
    local = OUTPUT / record["file"]
    builds().download(version(name, record["fingerprint"]), record["file"], local, record["sha256"])
    try:
        releases().put(os.environ["SOURCE_SHA"], settings["file"], local)
    finally:
        local.unlink(missing_ok=True)
    return {"file": settings["file"], "sha256": record["sha256"]}


def upload_state(name, fingerprint_value):
    """'uploaded' (the build's receipt exists) or 'pending' (the store must be asked, then maybe uploaded)."""
    store = STORES[name]
    try:
        listing = builds().listing(version(name, fingerprint_value))
    except (OSError, ValueError, KeyError, HTTPError) as error:
        print(f'{name}: {store["what"]} state unknown ({type(error).__name__}); the upload step re-checks the receipt')
        return "pending"
    return "uploaded" if store["receipt"] in listing else "pending"


def testflight_state(fingerprint_value):
    return upload_state("ipa", fingerprint_value)


def validate_receipt(receipt, record, name="ipa"):
    store = STORES[name]
    if not isinstance(receipt, dict) or receipt.get("schema") != 1 or any(
            receipt.get(key) != record[key] for key in ("fingerprint", "sha256", store["id"])):
        raise ValueError(f'{store["what"]} receipt does not belong to this {store["label"]}')
    if not isinstance(receipt.get("uploaded_at"), str) or not receipt["uploaded_at"]:
        raise ValueError(f'{store["what"]} receipt lacks its upload time')
    return receipt


def upload_receipt(name, record):
    receipt = builds().json(version(name, record["fingerprint"]), STORES[name]["receipt"])
    return None if receipt is None else validate_receipt(receipt, record, name)


def testflight_receipt(record):
    return upload_receipt("ipa", record)


def staging_label(env):
    """`STAGING <rc tag or release branch> <short sha>`: what testers see next to the staging build."""
    sha = env["SOURCE_SHA"]
    tags = git("tag", "--points-at", sha).decode().split()
    label = next((tag for tag in sorted(tags) if RC_TAG_ASCII.fullmatch(tag)), None)
    if label is None:
        ref = env.get("REF", "") if env.get("EVENT") != "pull_request" else "refs/heads/" + env.get("BASE", "")
        label = ref.removeprefix("refs/heads/")
    if not label.startswith(("release/", "v")):
        raise ValueError("Staging store builds come only from release events")
    return f"STAGING {label} {sha[:7]}"


def testflight_label(env):
    """`STAGING <rc tag or release branch> <short sha> → <staging API>`: "What to Test" in TestFlight."""
    return f'{staging_label(env)} → {config()["artifacts"]["ipa"]["env"]["EXPO_PUBLIC_API_BASE_URL"]}'


def play_label(env):
    """The Play release name, at most 50 characters: `STAGING <rc tag or release branch> <short sha>`."""
    label = staging_label(env)
    if len(label) > 50:
        raise ValueError("Play release names are limited to 50 characters")
    return label


def check_aab():
    """The built bundle is com.diid.stayflow with the staging versionCode, signed with the production key (build.py)."""
    verify_aab = distribution("build").verify_aab
    expo = json.loads((ROOT / "frontend/app/mobile/app.json").read_text())["expo"]
    path = OUTPUT / config()["artifacts"]["aab"]["file"]
    env = {key: value for key, value in os.environ.items() if key not in ANDROID_SECRETS}
    verify_aab(path, {"version": expo["version"], "build": android_version_code(os.environ)}, env)
    check_mobile(path, "aab")


def sign_ipa():
    """App Store export of the prebuilt project with the production certificate and profile (build.py)."""
    build = distribution("build")
    export_ios, fastlane_check, ios_signing = build.export_ios, build.fastlane_check, build.ios_signing
    build_number = os.environ["IPA_BUILD_NUMBER"]
    expo = json.loads((ROOT / "frontend/app/mobile/app.json").read_text())["expo"]
    env = {key: value for key, value in os.environ.items() if key not in APPLE_SECRETS}
    fastlane_check()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    name = config()["artifacts"]["ipa"]["file"]
    with tempfile.TemporaryDirectory(prefix="stayflow-staging-signing-") as private, ios_signing(Path(private)) as signing:
        path = export_ios(ROOT / "frontend/app/mobile", OUTPUT, {"version": expo["version"], "build": build_number}, env,
                          signing, name, "-jobs 2")
    check_mobile(path, "ipa")


def fetch_stored(name):
    """The stored build of this fingerprint, for an upload that has not started yet."""
    record = find(name, expected_fingerprint(name))
    if record is None:
        raise ValueError(f'No stored {STORES[name]["label"]} to upload')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    builds().download(version(name, record["fingerprint"]), record["file"], OUTPUT / config()["artifacts"][name]["file"],
                      record["sha256"])


def upload_once(name, env, label, deliver, ready, exists, share=lambda path, build: None):
    """Deliver the build to its store unless the store already has it, then record the receipt.

    A build number is delivered at most once per store, and the store itself is the authority on whether that
    happened: `exists(path, id)` asks it. A rerun of a job that died between uploading and recording the receipt
    therefore records the receipt without uploading, and one that died before the upload uploads. `ready()` fails
    first when the store tooling or credentials are missing, before anything is asked or sent. `share(path, id)`
    then hands the delivered build to its testers; it must be repeatable, since the receipt is only written after it,
    so a rerun after a failed share finds the build in the store and shares it again.
    """
    store, kind = STORES[name], STORES[name]["id"]
    fingerprint_value = expected_fingerprint(name)
    record = find(name, fingerprint_value)
    if record is None:
        raise ValueError(f'No verified {store["label"]} record to upload')
    existing = upload_receipt(name, record)
    if existing is not None:
        print(f'{name}: {store["what"]} build {existing[kind]} already uploaded; skipping')
        return existing
    path = OUTPUT / config()["artifacts"][name]["file"]
    if sha256(path) != record["sha256"]:
        raise ValueError(f'Local {store["label"]} differs from its build record')
    note = label(env)
    ready()
    found = exists(path, record[kind])
    if found:
        print(f'{name}: {store["what"]} already holds build {record[kind]}; recording it without uploading')
    else:
        deliver(path, note)
    share(path, record[kind])
    receipt = {"schema": 1, "fingerprint": fingerprint_value, "sha256": record["sha256"], kind: record[kind],
               store["note"]: note, "source": "store" if found else "upload", "run_url": env["RUN_URL"],
               "uploaded_at": datetime.now(timezone.utc).isoformat()}
    try:
        builds().put(version(name, fingerprint_value), store["receipt"], data=json.dumps(receipt, sort_keys=True).encode())
    except HTTPError as error:
        if error.code != 409:
            raise
        # A concurrent run recorded the same delivery first; its receipt is the write-once one.
        receipt = upload_receipt(name, record)
        if receipt is None:
            raise
    print(f'{name}: {store["what"]} build {record[kind]} delivered ({note})')
    return receipt


def distribution_publish():
    return distribution("publish")


def upload_testflight(env, deliver=None, exists=None, share=None):
    """The staging IPA goes to TestFlight and into the app's internal tester group."""
    if deliver is None:
        store = distribution_publish()
        return upload_once("ipa", env, testflight_label, lambda path, note: store.testflight(path, note), store.testflight_ready,
                           lambda path, build: store.testflight_has_build(build, ipa_identity(path)["version"]),
                           lambda path, build: store.testflight_share(build, ipa_identity(path)["version"]))
    return upload_once("ipa", env, testflight_label, deliver, lambda: None, exists or (lambda path, build: False),
                       share or (lambda path, build: None))


def upload_play(env, deliver=None, exists=None):
    """The staging AAB goes to the internal track of com.diid.stayflow as a completed, named release."""
    if deliver is None:
        store = distribution_publish()
        return upload_once("aab", env, play_label, lambda path, note: store.play(path, "internal", note), store.play_ready,
                           lambda path, code: store.play_has_build(code))
    return upload_once("aab", env, play_label, deliver, lambda: None, exists or (lambda path, code: False))


def validate_manifest(manifest, sha, tree, listing):
    if not isinstance(manifest, dict) or manifest.get("schema") != 1 or manifest.get("sha") != sha or manifest.get("tree") != tree:
        raise ValueError("Release manifest identity mismatch")
    for name in ("pwa", "console"):
        prefix = f'{os.environ["FE_IMAGE_PREFIX"]}-{name}@sha256:'
        image = manifest.get(f"{name}_image", "")
        if not shared.immutable_image(image, prefix):
            raise ValueError(f"Release manifest has an invalid {name} image")
    files = config()["artifacts"]
    entry = manifest.get("extension")
    if not isinstance(entry, dict) or entry.get("file") != files["extension"]["file"] or listing.get(entry["file"]) != entry.get("sha256"):
        raise ValueError("Release manifest file is missing or altered: extension")
    # A signed store bundle never becomes a release file: staging installs it from its store only.
    for name, store in STORES.items():
        if files[name]["file"] in listing:
            raise ValueError(f'The signed {store["label"]} must not be a staging download')
        reference_key, confirmed_key = store["keys"]
        reference, confirmed = manifest.get(reference_key), manifest.get(confirmed_key)
        if (not isinstance(reference, dict) or set(reference) != {"fingerprint", "sha256", store["id"]}
                or not HEX64.fullmatch(str(reference["fingerprint"])) or not HEX64.fullmatch(str(reference["sha256"]))
                or not store["pattern"].fullmatch(str(reference[store["id"]]))):
            raise ValueError(f'Release manifest has an invalid {store["label"]} reference')
        if (not isinstance(confirmed, dict) or set(confirmed) != {store["id"], "uploaded_at"}
                or confirmed[store["id"]] != reference[store["id"]]
                or not isinstance(confirmed["uploaded_at"], str) or not confirmed["uploaded_at"]):
            raise ValueError(f'Release manifest has no delivered {store["what"]} build')
    unknown = sorted(set(manifest) - MANIFEST_KEYS)
    if unknown:
        raise ValueError("Release manifest has unexpected fields: " + ", ".join(unknown))
    return manifest


def manifest(env):
    """Every artifact must have a verified build and both store builds must be delivered; the first manifest for a commit wins."""
    sha = env["SOURCE_SHA"]
    if not HEX40.fullmatch(sha):
        raise ValueError("Release manifest requires a commit SHA")
    tree = git("rev-parse", f"{sha}^{{tree}}").decode().strip()
    store = releases()
    existing = store.json(sha, "manifest.json")
    if existing is not None:
        print("Release manifest already published for this commit; verifying it")
        return validate_manifest(existing, sha, tree, store.listing(sha))
    fingerprints = json.loads(env["RELEASE_FINGERPRINTS"])
    records = {name: find(name, fingerprints[name]) for name in ARTIFACTS}
    missing = [name for name in ARTIFACTS if records[name] is None]
    if missing:
        raise ValueError("Required release builds are missing: " + ", ".join(missing))
    receipts = {name: upload_receipt(name, records[name]) for name in STORES}
    undelivered = [f'{info["what"]} ({name})' for name, info in STORES.items() if receipts[name] is None]
    if undelivered:
        raise ValueError("Required store builds are not delivered: " + ", ".join(undelivered))
    result = {"schema": 1, "sha": sha, "tree": tree, "pwa_image": records["pwa"]["image"],
              "console_image": records["console"]["image"],
              "extension": release_files("extension", records["extension"])}
    for name, info in STORES.items():
        reference, confirmed = info["keys"]
        result[reference] = {key: records[name][key] for key in ("fingerprint", "sha256", info["id"])}
        result[confirmed] = {info["id"]: receipts[name][info["id"]], "uploaded_at": receipts[name]["uploaded_at"]}
    data = json.dumps(result, sort_keys=True).encode()
    try:
        store.put(sha, "manifest.json", data=data)
    except HTTPError as error:
        if error.code != 409:
            raise
        result = store.json(sha, "manifest.json")
        print("::warning::A concurrent run published this commit's release manifest first; keeping it")
    validate_manifest(result, sha, tree, store.listing(sha))
    print(json.dumps(result, indent=2, sort_keys=True))
    return result


def build_web(selection):
    """Sequential builds share one install and the runner's CPU. One failure does not hide the others."""
    if not isinstance(selection, list) or not selection or any(name not in WEB for name in selection):
        raise ValueError("Invalid web build selection")
    failed = []
    for name in selection:
        env = environment(name, expected_fingerprint(name))
        script = ROOT / "frontend/tooling/ci/release" / config()["artifacts"][name]["script"]
        commands = [["bash", str(script), "build"]] if name == "extension" else [
            ["bash", str(script), stage, name] for stage in ("build", "scan", "push")]
        print(f"::group::{name}", flush=True)
        try:
            for command in commands:
                subprocess.run(command, env=env, check=True)
            publish(name)
        except (subprocess.CalledProcessError, OSError, ValueError, HTTPError) as error:
            print(f"::error::{name} release build failed: {error}")
            failed.append(name)
        finally:
            print("::endgroup::", flush=True)
    if failed:
        raise SystemExit("Release builds failed: " + ", ".join(failed))


def clean(names):
    """Remove this job's local images and build outputs; caches and other jobs' resources stay."""
    fingerprints = json.loads(os.environ.get("RELEASE_FINGERPRINTS") or "{}")
    failed = False
    for name in names:
        if name in ("pwa", "console"):
            env = {**os.environ, "RELEASE_FINGERPRINT": fingerprints[name]}
            failed |= subprocess.run(["bash", str(HERE / "web.sh"), "cleanup", name], env=env).returncode != 0
        elif name in ("ipa", "aab"):
            failed |= subprocess.run(["bash", str(HERE / f"{name}.sh"), "cleanup"]).returncode != 0
        elif name == "extension":
            shutil.rmtree(ROOT / "frontend/app/extension/.output", ignore_errors=True)
    shutil.rmtree(OUTPUT, ignore_errors=True)
    if failed:
        raise SystemExit("Release build cleanup failed")


def store_job(name):
    """Job outputs: `stored` skips the build, `upload` is false only when the build's store receipt exists."""
    fingerprint_value = expected_fingerprint(name)
    stored = find(name, fingerprint_value) is not None
    state = upload_state(name, fingerprint_value) if stored else "pending"
    print(f"{name}: {'stored' if stored else 'build'}, {STORES[name]['what']} {state}")
    return {"stored": stored, "upload": state == "pending"}


def ipa_job():
    return store_job("ipa")


if __name__ == "__main__":
    command, arguments = (sys.argv[1:2] or [""])[0], sys.argv[2:]
    if command == "plan":
        outputs.write(**plan(os.environ))
    elif command == "run" and len(arguments) > 2 and arguments[0] in ARTIFACTS and arguments[1] == "--":
        name = arguments[0]
        os.execvpe(arguments[2], arguments[2:], environment(name, expected_fingerprint(name)))
    elif command == "publish" and len(arguments) == 1 and arguments[0] in ARTIFACTS:
        publish(arguments[0])
    elif command == "zip-extension" and len(arguments) == 2:
        zip_extension(arguments[0], arguments[1], config()["artifacts"]["extension"]["env"]["WXT_API_BASE_URL"])
    elif command == "check" and len(arguments) == 2 and arguments[0] in ("ipa", "aab"):
        check_mobile(arguments[1], arguments[0])
    elif command == "manifest":
        manifest(os.environ)
    elif command == "ipa-job":
        outputs.write(**ipa_job())
    elif command == "aab-job":
        outputs.write(**store_job("aab"))
    elif command == "sign-ipa":
        sign_ipa()
    elif command == "check-aab":
        check_aab()
    elif command == "set-version-code" and len(arguments) == 1:
        distribution("build").set_android_version_code(Path(arguments[0]), os.environ.get("AAB_VERSION_CODE", ""))
    elif command == "fetch-ipa":
        fetch_stored("ipa")
    elif command == "fetch-aab":
        fetch_stored("aab")
    elif command == "testflight":
        upload_testflight(os.environ)
    elif command == "play-internal":
        upload_play(os.environ)
    elif command == "build-web":
        build_web(json.loads(os.environ["BUILD_WEB"]))
    elif command == "clean" and all(name in ARTIFACTS for name in arguments):
        clean(arguments)
    else:
        raise SystemExit("Usage: artifacts.py plan|run ARTIFACT -- COMMAND...|publish ARTIFACT|build-web|"
                         "zip-extension SRC OUT|check ipa|aab FILE|manifest|ipa-status|ipa-job|aab-status|aab-job|"
                         "sign-ipa|check-aab|set-version-code GRADLE|fetch-ipa|fetch-aab|testflight|play-internal|clean [ARTIFACT...]")
