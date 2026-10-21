"""iOS development client on the Mac runner: Expo dev client of the mobile app, uploaded to TestFlight as `com.diid.stayflow.dev`.

Developers install it once from TestFlight and point it at their Metro server, so a new upload is needed only when
native code changes; the "iOS dev client" workflow starts it by hand. It signs and uploads with the same code as the
App Store lanes (infrastructure/deployment/distribution: build.py, publish.py) for the bundle id and profile of the
development app, and keeps no record, manifest, receipt or staging label: the store itself is the only state.

expo-dev-launcher and expo-dev-menu are linked into Debug configurations only, so the archive is Debug (exported for
App Store Connect with the development app's App Store profile). A Debug device build would bundle JavaScript, but the
client loads it from Metro: SKIP_BUNDLING (and the runner's IP file) keep the bundle step out of the archive.
"""
import importlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[4]
DISTRIBUTION = ROOT / "infrastructure/deployment/distribution"
MOBILE = ROOT / "frontend/app/mobile"
BUNDLE = "com.diid.stayflow.dev"
PROFILE_SECRET = "IOS_DEV_PROFILE_BASE64"
CONFIGURATION = "Debug"
# Expo names the Xcode project after the sanitized app name of app.config.ts ("StayFlow Dev").
PROJECT = "StayFlowDev"
IPA = "stayflow-dev.ipa"
# The four performance cores of the runner's M1 (8 GB): measured on the first dispatch, against 2 for the store archives.
XCODE_JOBS = "-jobs 4"
TEMPORARY_PREFIX = "stayflow-dev-client-"
BUILD_NUMBER = re.compile(r"[1-9][0-9]{0,8}")  # Apple allows at most nine digits in a build number component
BRANCH = re.compile(r"[A-Za-z0-9._/-]+")
# Signing and store credentials reach only build.py's signing and publish.py's upload, never a tool Expo or Xcode runs.
HIDDEN = ("IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64", PROFILE_SECRET, "ASC_PRIVATE_KEY")
# The development app has no push: a Firebase file of another application must never reach its project.
NO_FIREBASE = ("GOOGLE_SERVICES_PLIST", "GOOGLE_SERVICES_PLIST_BASE64", "GOOGLE_SERVICES_JSON", "GOOGLE_SERVICES_JSON_BASE64")


def distribution(module):
    """A module of the distribution folder; the one allowed dependency between the two folders, one way only."""
    if str(DISTRIBUTION) not in sys.path:
        sys.path.insert(0, str(DISTRIBUTION))
    return importlib.import_module(module)


def build_number(env):
    """CFBundleVersion: the Gitea run number. The development app is its own app, so it never competes with a store build number."""
    number = env.get("RUN_NUMBER", "")
    if not BUILD_NUMBER.fullmatch(number):
        raise ValueError("The iOS dev client needs the CI run number RUN_NUMBER, a positive integer of at most nine digits")
    return number


def branch(env):
    """The branch (or tag) the run was started on, from `Use workflow from`."""
    ref = env.get("REF", "")
    name = ref.removeprefix("refs/heads/").removeprefix("refs/tags/") if ref.startswith(("refs/heads/", "refs/tags/")) else ""
    if not BRANCH.fullmatch(name):
        raise ValueError("The iOS dev client needs REF, a refs/heads/ or refs/tags/ reference with a plain name")
    return name


def changelog(env, sha):
    """`DEV <branch> <short sha>`: "What to Test" in TestFlight."""
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("The iOS dev client needs the checked-out commit")
    return f"DEV {branch(env)} {sha[:7]}"


def checked_out_commit():
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()


def app_version():
    """CFBundleShortVersionString: app.json `version`, as for every other build of the mobile app."""
    return json.loads((MOBILE / "app.json").read_text())["expo"]["version"]


def tool_env(env):
    """What prebuild, pod install and Xcode inherit: no Apple secrets, no Firebase, the dev variant, no JavaScript bundling."""
    hidden = (*HIDDEN, *NO_FIREBASE)
    result = {key: value for key, value in env.items() if key not in hidden}
    node = shutil.which("node", path=env.get("PATH"))
    if node is None:
        raise ValueError("node is required on the runner")
    result.update(STAYFLOW_IOS_DEV_CLIENT="1", NODE_ENV="development", CI="1", RCT_NO_LAUNCH_PACKAGER="1", NODE_BINARY=node,
                  EXPO_NO_DOTENV="1", EXPO_NO_TELEMETRY="1", SKIP_BUNDLING="1", SKIP_BUNDLING_METRO_IP="1")
    return result


def prebuild(env, number):
    """The native iOS project of the dev variant with its build number, checked to be the dev variant."""
    process = subprocess.run(["node", "node_modules/expo/bin/cli", "prebuild", "--platform", "ios", "--no-install", "--clean"],
                             cwd=MOBILE, env=env, timeout=3600)
    if process.returncode:
        raise RuntimeError(f"expo prebuild failed (exit {process.returncode})")
    plist = MOBILE / "ios" / PROJECT / "Info.plist"
    if not plist.is_file():
        raise ValueError(f"Expo did not create ios/{PROJECT}/Info.plist for the dev client")
    info = plistlib.loads(plist.read_bytes())
    if info.get("NSAppTransportSecurity") != {"NSAllowsArbitraryLoads": True}:
        raise ValueError("The dev client project does not allow plain HTTP: STAYFLOW_IOS_DEV_CLIENT did not reach app.config.ts")
    if any((MOBILE / "ios").rglob("GoogleService-Info.plist")):
        raise ValueError("The dev client has no push: its project must not carry a Firebase file")
    info["CFBundleVersion"] = number
    plist.write_bytes(plistlib.dumps(info))


def build(env=None, sha=None):
    """Check the store credentials, then prebuild, sign, export, upload and share the dev client; a delivered build is only shared again."""
    env = os.environ if env is None else env
    if platform.system() != "Darwin":
        raise ValueError("The iOS dev client requires macOS and Xcode")
    number, version = build_number(env), app_version()
    note = changelog(env, sha or checked_out_commit())
    store, signing_code = distribution("publish"), distribution("build")
    # Credentials and the pinned fastlane fail before anything is built.
    store.testflight_ready()
    if store.testflight_has_build(number, version, BUNDLE):
        # An earlier attempt of this run uploaded and processed it, then died before sharing: only the sharing is left.
        print(f"TestFlight already holds {BUNDLE} build {number}; sharing it without building or uploading again")
        store.testflight_share(number, version, bundle=BUNDLE)
        return
    tools = tool_env(env)
    prebuild(tools, number)
    with tempfile.TemporaryDirectory(prefix=TEMPORARY_PREFIX) as private, \
            signing_code.ios_signing(Path(private), BUNDLE, PROFILE_SECRET) as signing:
        ipa = signing_code.export_ios(MOBILE, Path(private) / "out", {"version": version, "build": number}, tools, signing,
                                      IPA, XCODE_JOBS, BUNDLE, CONFIGURATION, PROJECT)
        store.testflight(ipa, note, BUNDLE)
    store.testflight_share(number, version, bundle=BUNDLE)
    print(f"{BUNDLE} build {number} delivered ({note})")


def cleanup():
    """The generated native project and any private signing folder a killed run left behind."""
    shutil.rmtree(MOBILE / "ios", ignore_errors=True)
    for leftover in Path(tempfile.gettempdir()).glob(TEMPORARY_PREFIX + "*"):
        shutil.rmtree(leftover, ignore_errors=True)


def main(argv):
    if argv[1:] == ["build"]:
        build()
    elif argv[1:] == ["cleanup"]:
        cleanup()
    else:
        raise SystemExit("Usage: ios_dev_client.py build|cleanup")


if __name__ == "__main__":
    main(sys.argv)
