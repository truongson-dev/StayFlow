"""Production packaging using existing frontend loaders and provisioned native tools."""
import base64
import contextlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile
import zipfile
from urllib.parse import urlsplit
from core import FASTLANE_VERSION, android_version_code, require

ROOT = Path(__file__).resolve().parents[3]
GRADLE_VERSION_CODE = re.compile(r"^([ \t]*)versionCode [0-9]+[ \t]*$", re.MULTILINE)
# Every App Store archive (Prod seal and the staging IPA) builds the Pods at the app's minimum iOS (Expo's Podfile
# default, 15.1): Xcode 27 refuses the older deployment targets some pods still declare. arm64 is the only App Store slice.
IOS_ARCHIVE_SETTINGS = "IPHONEOS_DEPLOYMENT_TARGET=15.1 ARCHS=arm64"
# The App Store application and the secret that holds its provisioning profile. The iOS development client of
# frontend/tooling/ci/dev-client signs another application (its own bundle id and profile) with the same code below.
IOS_BUNDLE = "com.diid.stayflow"
IOS_PROFILE_SECRET = "IOS_PROFILE_BASE64"
PROFILE_FOLDERS = ("Library/Developer/Xcode/UserData/Provisioning Profiles", "Library/MobileDevice/Provisioning Profiles")


def run(args, cwd=ROOT, env=None, capture=False, show_errors=False, log=None):
    # Tool output may contain credentials. Never upload raw signing/store logs; show_errors is only for
    # commands whose stderr carries no secret (e.g. decoding a provisioning profile). `log` keeps the output in a
    # private file instead, for a caller that surfaces only its `error:` lines (xcodebuild).
    with tempfile.TemporaryFile() as output, tempfile.TemporaryFile() as errors, \
            (open(log, "wb") if log else contextlib.nullcontext()) as kept:
        result = subprocess.run(args, cwd=cwd, env=env, stdout=kept or output,
                                stderr=subprocess.STDOUT if kept else errors if show_errors else subprocess.DEVNULL if capture else output,
                                timeout=3600)
        if result.returncode:
            errors.seek(0)
            detail = errors.read().decode(errors="replace").strip()[-500:] if show_errors else ""
            raise RuntimeError(f"{Path(args[0]).name} step failed (exit {result.returncode}); inspect provisioned toolchain/configuration"
                               + (": " + detail if detail else ""))
        output.seek(0)
        return output.read() if capture else b""


def set_android_version_code(gradle, code):
    """The generated Android project's versionCode becomes the CI run number (core.android_version_code).

    Shared by the production build and the staging Play lane. Exactly one `versionCode N` line must exist:
    anything else means the Expo template changed, and the bundle check would fail later anyway.
    """
    text, count = GRADLE_VERSION_CODE.subn(lambda match: f"{match[1]}versionCode {android_version_code(code)}", gradle.read_text())
    if count != 1:
        raise ValueError("Expo did not generate exactly one versionCode in android/app/build.gradle")
    gradle.write_text(text)


def fastlane_check():
    output = run(["fastlane", "--version"], capture=True).decode()
    if not re.search(r"fastlane " + re.escape(FASTLANE_VERSION) + r"(?:\s|$)", output):
        raise ValueError("Provision fastlane " + FASTLANE_VERSION + " before enabling native distribution")


def profile_bytes(value, secret=IOS_PROFILE_SECRET):
    """The profile secret decoded; refuses what is not a signed .mobileprovision (DER CMS) with the likely mistake."""
    data = base64.b64decode(value, validate=True)
    if data[:1] == b"\x30":
        return data
    if data.lstrip()[:6] in (b"<?xml ", b"<plist") or data.lstrip()[:7] == b"<!DOCTY":
        raise ValueError(f"{secret} holds a decoded plist, not the signed .mobileprovision; encode the original file")
    try:
        twice = base64.b64decode(data, validate=True)[:1] == b"\x30"
    except ValueError:
        twice = False
    if twice:
        raise ValueError(f"{secret} is base64-encoded twice; encode the .mobileprovision once")
    raise ValueError(f"{secret} is not a .mobileprovision (signed CMS data expected)")


def private_file(directory, name, value, encoded=True):
    path = directory / name
    path.write_bytes(base64.b64decode(value, validate=True) if encoded else value if isinstance(value, bytes) else value.encode())
    path.chmod(0o600)
    return path


def build(app, output, expected):
    directory = "extension" if app == "extension" else "mobile"
    source = ROOT / "frontend/app" / directory
    config = json.loads(require("DISTRIBUTION_BUILD_ENV_JSON"))
    if not isinstance(config, dict) or any(not isinstance(v, str) for v in config.values()):
        raise ValueError("Build config must be an object of string values")
    allowed = {"WXT_API_BASE_URL", "WXT_CONSOLE_URL", "WXT_ACCOMMODATION_ID", "WXT_ACCOMMODATION_NAME"} if app == "extension" else {
        "EXPO_PUBLIC_API_BASE_URL", "EXPO_PUBLIC_CONSOLE_URL", "EXPO_PUBLIC_ACCOMMODATION_ID", "EXPO_PUBLIC_ACCOMMODATION_NAME",
        "STAYFLOW_RELEASE_KEYSTORE_BASE64", "STAYFLOW_RELEASE_PROPERTIES_BASE64",
        "GOOGLE_SERVICES_JSON_BASE64", "GOOGLE_SERVICES_PLIST_BASE64"}
    if set(config) - allowed:
        raise ValueError("Unknown production build configuration key")
    url = config.get("WXT_API_BASE_URL" if app == "extension" else "EXPO_PUBLIC_API_BASE_URL", "")
    if url != require("DISTRIBUTION_API_ORIGIN") or not url.startswith("https://"):
        raise ValueError("Production API origin mismatch")
    console_key = "WXT_CONSOLE_URL" if app == "extension" else "EXPO_PUBLIC_CONSOLE_URL"
    console_url = urlsplit(config.get(console_key, ""))
    if (console_url.scheme != "https" or not console_url.hostname or console_url.username or
            console_url.password or console_url.query or console_url.fragment):
        raise ValueError(f"Missing or invalid {console_key}: HTTPS Console base URL required")
    # Do not expose store/publishing credentials to dependency scripts or compilers.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("DISTRIBUTION_", "CWS_", "PLAY_", "ASC_", "IOS_", "GITHUB_TOKEN", "ACTIONS_RUNTIME_TOKEN"))}
    env.update(config, NODE_ENV="production", STAYFLOW_BUILD_ENV="provided", EXPO_NO_DOTENV="1",
               FASTLANE_SKIP_UPDATE_CHECK="1", FASTLANE_HIDE_CHANGELOG="1", FASTLANE_OPT_OUT_USAGE="1")
    if app == "android":
        for key in ("STAYFLOW_RELEASE_KEYSTORE_BASE64", "STAYFLOW_RELEASE_PROPERTIES_BASE64", "GOOGLE_SERVICES_JSON_BASE64"):
            if not config.get(key):
                raise ValueError("Missing Android signing/Firebase build configuration")
        require("BUNDLETOOL_JAR")
    if app == "ios" and not config.get("GOOGLE_SERVICES_PLIST_BASE64"):
        raise ValueError("Missing iOS Firebase build configuration")
    install_env = {k: v for k, v in env.items() if not k.startswith(("STAYFLOW_RELEASE_", "GOOGLE_SERVICES_"))}
    run(["pnpm", "install", "--frozen-lockfile", "--prod=false"], ROOT / "frontend", install_env)
    if app == "extension":
        run(["pnpm", "--filter", "@repo/extension", "build"], ROOT / "frontend", env)
        built = source / ".output/chrome-mv3"
        manifest = json.loads((built / "manifest.json").read_text())
        if manifest["version"] != expected["version"] or manifest.get("manifest_version") != 3:
            raise ValueError("Extension manifest mismatch")
        with zipfile.ZipFile(output / "extension.zip", "w", zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(built.rglob("*")):
                if path.is_symlink():
                    raise ValueError("Unexpected symlink in extension package")
                if path.is_file():
                    archive.write(path, path.relative_to(built))
        return ["extension.zip"]
    fastlane_check()
    with tempfile.TemporaryDirectory(prefix="stayflow-distribution-signing-") as temporary:
        private = Path(temporary)
        try:
            for variable, filename, target in [
                ("GOOGLE_SERVICES_JSON_BASE64", "google-services.json", "GOOGLE_SERVICES_JSON"),
                ("GOOGLE_SERVICES_PLIST_BASE64", "GoogleService-Info.plist", "GOOGLE_SERVICES_PLIST")]:
                if config.get(variable):
                    env[target] = str(private_file(private, filename, config[variable]))
            run(["pnpm", "exec", "expo", "prebuild", "--platform", "android" if app == "android" else "ios",
                 "--clean", "--no-install"], source, env)
            if app == "android":
                for key in ("STAYFLOW_RELEASE_KEYSTORE_BASE64", "STAYFLOW_RELEASE_PROPERTIES_BASE64", "GOOGLE_SERVICES_JSON_BASE64"):
                    if not config.get(key):
                        raise ValueError("Missing Android signing/Firebase build configuration")
                set_android_version_code(source / "android/app/build.gradle", expected["build"])
                run(["bash", "android.sh", "aab"], source, env)
                run(["bash", "android.sh", "release"], source, env)
                for name, location in [("android.aab", "bundle/release/app-release.aab"), ("android.apk", "apk/release/app-release.apk")]:
                    shutil.copyfile(source / "android/app/build/outputs" / location, output / name)
                sdk = Path(env.get("ANDROID_HOME", env.get("ANDROID_SDK_ROOT", "")))
                tools = sorted((sdk / "build-tools").glob("*/apksigner"))
                if not tools:
                    raise ValueError("Android SDK apksigner required")
                signature = run([str(tools[-1]), "verify", "--print-certs", str(output / "android.apk")], env=env, capture=True).decode()
                if require("ANDROID_SIGNING_SHA256").lower().replace(":", "") not in signature.lower():
                    raise ValueError("APK signing fingerprint mismatch")
                badging = run([str(tools[-1].parent / "aapt"), "dump", "badging", str(output / "android.apk")], env=env, capture=True).decode()
                if (f"versionCode='{expected['build']}'" not in badging or f"versionName='{expected['version']}'" not in badging
                        or "name='com.diid.stayflow'" not in badging):
                    raise ValueError("Packaged Android identity mismatch")
                verify_aab(output / "android.aab", expected, env)
                return ["android.aab", "android.apk"]
            with ios_signing(private) as signing:
                export_ios(source, output, expected, env, signing)
            return ["ios.ipa"]
        finally:
            # Generated native projects may contain Firebase config; never cache/upload them.
            shutil.rmtree(source / ("android" if app == "android" else "ios"), ignore_errors=True)


def verify_aab(aab, expected, env):
    """The AAB's packaged identity (package, versionCode, versionName) and that it is signed by ANDROID_SIGNING_SHA256.

    Shared with the staging Play lane (frontend/tooling/ci/release): a staging bundle is checked exactly like a
    production one, so it can never carry another application id or be signed with a key production would not use.
    """
    bundletool = require("BUNDLETOOL_JAR")
    for xpath, wanted in [("/manifest/@package", "com.diid.stayflow"),
                           ("/manifest/@android:versionCode", expected["build"]),
                           ("/manifest/@android:versionName", expected["version"])]:
        actual = run(["java", "-jar", bundletool, "dump", "manifest", "--bundle=" + str(aab),
                      "--xpath=" + xpath], env=env, capture=True).decode().strip()
        if actual != wanted:
            raise ValueError("Packaged AAB identity mismatch")
    verification = run(["jarsigner", "-verify", str(aab)], env={**env, "LC_ALL": "C"}, capture=True).decode()
    if "jar verified." not in verification:
        raise ValueError("AAB signature verification failed")
    signature = run(["keytool", "-printcert", "-jarfile", str(aab)], env=env, capture=True).decode()
    if require("ANDROID_SIGNING_SHA256").lower().replace(":", "") not in signature.lower().replace(":", ""):
        raise ValueError("AAB signing fingerprint mismatch")


@contextlib.contextmanager
def ios_signing(private, bundle=IOS_BUNDLE, profile_secret=IOS_PROFILE_SECRET):
    """The App Store certificate in a temporary keychain and its profile installed; both removed afterwards.

    Shared with the staging TestFlight lane (frontend/tooling/ci/release): one certificate, profile and
    identity check for com.diid.stayflow, so staging can never sign with anything production would not. The iOS
    development client (frontend/tooling/ci/dev-client) passes its own bundle id and profile secret; the profile must
    be for exactly that bundle.
    """
    keychain = private / "distribution.keychain-db"
    installed_profiles = []
    original_keychains = None
    try:
        profile = private_file(private, "distribution.mobileprovision", profile_bytes(require(profile_secret), profile_secret), encoded=False)
        certificate = private_file(private, "distribution.p12", require("IOS_CERTIFICATE_BASE64"))
        password = require("IOS_CERTIFICATE_PASSWORD")
        key_password = __import__("secrets").token_urlsafe(32)
        run(["security", "create-keychain", "-p", key_password, str(keychain)])
        original_keychains = __import__("shlex").split(run(["security", "list-keychains", "-d", "user"], capture=True).decode())
        # Ours first in the user's search list, ahead of the login keychain that may hold another copy of the
        # certificate. Only a process in the user's login session reads this list (see the check below).
        run(["security", "list-keychains", "-d", "user", "-s", str(keychain), *original_keychains])
        run(["security", "unlock-keychain", "-p", key_password, str(keychain)])
        run(["security", "set-keychain-settings", "-lut", "7200", str(keychain)])
        run(["security", "import", str(certificate), "-k", str(keychain), "-P", password, "-T", "/usr/bin/codesign"])
        run(["security", "set-key-partition-list", "-S", "apple-tool:,apple:", "-s", "-k", key_password, str(keychain)])
        # Decoding imports the profile's signer certificates into a keychain; name ours, because the runner's
        # login keychain stays locked without a GUI login and refuses the write.
        profile_data = plistlib.loads(run(["security", "cms", "-D", "-k", str(keychain), "-i", str(profile)], capture=True, show_errors=True))
        team = require("IOS_TEAM_ID")
        if profile_data["TeamIdentifier"] != [team] or profile_data["Entitlements"]["application-identifier"] != f"{team}.{bundle}":
            raise ValueError("iOS provisioning identity mismatch")
        if profile_data.get("ProvisionedDevices") or profile_data.get("ProvisionsAllDevices") or profile_data["Entitlements"].get("get-task-allow"):
            raise ValueError("App Store distribution profile required")
        identities = run(["security", "find-identity", "-v", "-p", "codesigning", str(keychain)], capture=True).decode()
        profile_certificates = [__import__("hashlib").sha1(cert).hexdigest().upper() for cert in profile_data.get("DeveloperCertificates", [])]
        if not any(fingerprint in identities for fingerprint in profile_certificates):
            # Certificate SHA-1 fingerprints and identity names are public; they tell a renewed certificate (renew the
            # profile) from an untrusted one (missing Apple intermediate), which the valid-only listing hides.
            every_identity = run(["security", "find-identity", "-p", "codesigning", str(keychain)], capture=True).decode()
            raise ValueError("iOS provisioning profile does not include the IOS_CERTIFICATE_BASE64 signing certificate; "
                             f"profile {profile_data.get('Name')!r} lists {', '.join(profile_certificates) or 'no certificate'}; "
                             f"the keychain holds: {' '.join(every_identity.split())}")
        # Xcode resolves the identity through the search list, not a keychain path. A launchd daemon (even one with
        # UserName) searches only the System keychain and would fail later with "No signing certificate".
        visible = run(["security", "find-identity", "-v", "-p", "codesigning"], capture=True).decode()
        if not any(fingerprint in visible for fingerprint in profile_certificates):
            raise ValueError("The signing keychain is not in this session's keychain search list: run the Mac runner "
                             "as a LaunchAgent in the logged-in user's session (infrastructure/deployment/distribution/README.md)")
        uuid = profile_data["UUID"]
        if not re.fullmatch(r"[a-fA-F0-9-]+", uuid):
            raise ValueError("Invalid provisioning UUID")
        # Xcode 16+ reads UserData; older Xcode and fastlane read MobileDevice. Install in both, restore both.
        for folder in PROFILE_FOLDERS:
            target = Path.home() / folder / (uuid + ".mobileprovision")
            target.parent.mkdir(parents=True, exist_ok=True)
            installed_profiles.append((target, target.read_bytes() if target.exists() else None))
            shutil.copyfile(profile, target)
            target.chmod(0o600)
        yield {"keychain": keychain, "profile": profile_data, "team": team}
    finally:
        for target, backup in installed_profiles:
            if backup is None:
                target.unlink(missing_ok=True)
            else:
                target.write_bytes(backup)
        if original_keychains is not None:
            run(["security", "list-keychains", "-d", "user", "-s", *original_keychains])
        if keychain.exists():
            run(["security", "delete-keychain", str(keychain)])


def export_ios(source, output, expected, env, signing, name="ios.ipa", xcargs="", bundle=IOS_BUNDLE, configuration="Release",
               project="StayFlow"):
    """pod install, an archive through fastlane, then an App Store export by xcodebuild; the packaged identity must be `expected`.

    The export is xcodebuild's own: fastlane 2.241.1 accepts only the method name "app-store", which Xcode replaced by
    "app-store-connect" (Xcode 27 lists only the new name).

    `bundle` is the application the profile and the packaged identity are for, `configuration` the Xcode build
    configuration that is archived and `project` the name Expo gave the Xcode project (the sanitized app name). The
    defaults are the App Store app; the iOS development client (frontend/tooling/ci/dev-client) archives Debug,
    the only configuration that links expo-dev-launcher.
    """
    team, profile_data, keychain = signing["team"], signing["profile"], signing["keychain"]
    private = keychain.parent
    export = private / "export.plist"
    export.write_bytes(plistlib.dumps({"method": "app-store-connect", "teamID": team,
        "signingStyle": "manual", "provisioningProfiles": {bundle: profile_data["Name"]}}))
    run(["pod", "install"], source / "ios", env)
    # The build log stays in the private folder (removed with the keychain), not in ~/Library/Logs/gym.
    log, archive, exported = private / "gym", private / f"{project}.xcarchive", private / "export"
    try:
        run(["fastlane", "run", "build_app", "buildlog_path:" + str(log), "workspace:" + str(source / f"ios/{project}.xcworkspace"),
             "scheme:" + project, "configuration:" + configuration, "skip_package_ipa:true", "archive_path:" + str(archive),
             # Expo's project asks for a development identity ("iOS Development"); the App Store profile only lists
             # a distribution certificate, so the archive must ask for that kind.
             "xcargs:DEVELOPMENT_TEAM=" + team + " CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=\"Apple Distribution\" PROVISIONING_PROFILE_SPECIFIER=" + __import__("shlex").quote(profile_data["Name"]) + " OTHER_CODE_SIGN_FLAGS=\"--keychain " + str(keychain) + "\" " + IOS_ARCHIVE_SETTINGS + (" " + xcargs if xcargs else "")], source, env)
        log.mkdir(parents=True, exist_ok=True)
        run(["xcodebuild", "-exportArchive", "-archivePath", str(archive), "-exportOptionsPlist", str(export),
             "-exportPath", str(exported)], source, env, log=log / "export.log")
    except RuntimeError as failure:
        # fastlane's own output stays hidden (it may echo credentials); xcodebuild's `error:` lines name only
        # targets, settings and certificate kinds.
        errors = [line.strip() for path in sorted(log.glob("*.log")) for line in path.read_text(errors="replace").splitlines()
                  if " error: " in line or line.startswith("error: ")]
        if not errors:
            raise
        raise RuntimeError(f"{failure}; xcodebuild: " + " | ".join(errors[:5])[:1500]) from None
    packages = sorted(exported.glob("*.ipa"))
    if len(packages) != 1:
        raise ValueError("Expected one exported iOS package")
    output.mkdir(parents=True, exist_ok=True)
    shutil.move(packages[0], output / name)
    with zipfile.ZipFile(output / name) as archive:
        names = [n for n in archive.namelist() if re.fullmatch(r"Payload/[^/]+\.app/Info.plist", n)]
        if len(names) != 1:
            raise ValueError("Expected one packaged iOS application")
        info = plistlib.loads(archive.read(names[0]))
        if (info["CFBundleIdentifier"] != bundle or info["CFBundleShortVersionString"] != expected["version"]
                or info["CFBundleVersion"] != expected["build"]):
            raise ValueError("Packaged iOS identity mismatch")
    return output / name
