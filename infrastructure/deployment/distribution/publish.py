"""Store upload adapters; Google Play targets the explicitly configured track."""
import base64
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import urllib.error

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib.http_client import NoRedirect  # noqa: E402

from core import android_version_code, require
from build import IOS_BUNDLE, run, fastlane_check, private_file

PLAY_TRACK = re.compile(r"[a-zA-Z0-9_-]{1,100}")
CHROME_SCOPE = "https://www.googleapis.com/auth/chromewebstore"
PLAY_SCOPE = "https://www.googleapis.com/auth/androidpublisher"
PLAY_API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.diid.stayflow"
ASC_API = "https://api.appstoreconnect.apple.com/v1"
# Internal TestFlight group (App Store Connect > TestFlight) that receives every staging build; the iOS development
# app (com.diid.stayflow.dev) has a group of the same name for its builds.
TESTFLIGHT_INTERNAL_GROUP = "StayFlow Internal"


class StoreApiError(RuntimeError):
    def __init__(self, status, reason="UNSPECIFIED"):
        self.status = status
        self.reason = reason
        super().__init__(f"Store API failed (HTTP {status}, {reason}); no automatic mutation retry")


ASC_ERROR_CODE = re.compile(r"[A-Z][A-Z0-9_]{1,63}(?:\.[A-Z0-9_]{1,63}){0,3}")


def safe_error_reason(error):
    # Only provider enum values may leave the adapter, never messages/metadata/body.
    known = {"SERVICE_DISABLED", "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "PERMISSION_DENIED",
             "UNAUTHENTICATED", "NOT_FOUND", "CONSUMER_INVALID", "RESOURCE_EXHAUSTED"}
    try:
        body = json.loads(error.read(16384))
        payload = body.get("error", {})
        for detail in payload.get("details", []):
            if detail.get("@type") == "type.googleapis.com/google.rpc.ErrorInfo":
                reason = detail.get("reason")
                if reason in known:
                    return reason
        if payload.get("status") in known:
            return payload["status"]
        # App Store Connect: `errors[].code` is an upper-case dotted enum such as STATE_ERROR or ENTITY_ERROR.ATTRIBUTE.INVALID.
        for item in body.get("errors", []):
            if isinstance(item.get("code"), str) and ASC_ERROR_CODE.fullmatch(item["code"]):
                return item["code"]
    except (ValueError, TypeError, AttributeError):
        pass
    return "UNSPECIFIED"


def http(url, token=None, data=None, content_type="application/json", method=None):
    """One JSON request; an empty response body (such as a 204) is `{}`."""
    headers = {"Content-Type": content_type}
    if token:
        headers["Authorization"] = "Bearer " + token
    try:
        with urllib.request.build_opener(NoRedirect).open(
                urllib.request.Request(url, data=data, headers=headers, method=method), timeout=180) as response:
            body = response.read()
    except urllib.error.HTTPError as error:
        raise StoreApiError(error.code, safe_error_reason(error)) from None
    return json.loads(body) if body else {}


def b64url(value):
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def openssl_sign(key, message):
    """The DER signature of `openssl dgst -sha256 -sign` over the message, with the key in a private temporary file."""
    with tempfile.TemporaryDirectory() as directory:
        key_file = private_file(Path(directory), "key.pem", key, encoded=False)
        source = private_file(Path(directory), "claims", message, encoded=False)
        return run(["openssl", "dgst", "-sha256", "-sign", str(key_file), str(source)], capture=True)


def google_token(config, scope=CHROME_SCOPE):
    now = int(time.time())
    claims = {"iss": config["client_email"], "scope": scope,
              "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 1800}
    message = b64url(json.dumps({"alg": "RS256", "typ": "JWT"}).encode()) + "." + b64url(json.dumps(claims).encode())
    signature = openssl_sign(config["private_key"], message)
    data = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                   "assertion": message + "." + b64url(signature)}).encode()
    return http("https://oauth2.googleapis.com/token", data=data, content_type="application/x-www-form-urlencoded")["access_token"]


def chrome(output, manifest):
    token = google_token(json.loads(require("CWS_SERVICE_ACCOUNT_JSON")))
    publisher = require("CWS_PUBLISHER_ID")
    item = require("CWS_EXTENSION_ID")
    if not all(__import__("re").fullmatch(r"[a-zA-Z0-9_-]+", v) for v in (publisher, item)):
        raise ValueError("Invalid Chrome publisher/item identity")
    name = f"publishers/{publisher}/items/{item}"
    result = http(f"https://chromewebstore.googleapis.com/upload/v2/{name}:upload", token,
                  (output / "extension.zip").read_bytes(), "application/zip")
    state = result.get("uploadState")
    if state == "SUCCEEDED" and result.get("crxVersion") == manifest["version"]:
        return "uploaded-draft"
    if state == "IN_PROGRESS":
        # Do not turn async acceptance into success or keep a runner for review.
        raise RuntimeError("Chrome upload is processing; inspect dashboard before acknowledging a retry")
    raise ValueError("Chrome did not confirm the expected uploaded version")


def fastlane_env():
    env = os.environ.copy()
    env.update(FASTLANE_SKIP_UPDATE_CHECK="1", FASTLANE_HIDE_CHANGELOG="1", FASTLANE_OPT_OUT_USAGE="1",
               FASTLANE_SKIP_DOCS="1", CI="true")
    return env


def native(app, output, manifest):
    if app == "ios":
        testflight(output / "ios.ipa")
        return "uploaded-processing-pending"
    track = require("PLAY_TRACK")
    if manifest.get("track") != track or not PLAY_TRACK.fullmatch(track):
        raise ValueError("Google Play track does not match the verified manifest")
    play(output / "android.aab", track)
    return "uploaded-track"


def play_ready():
    """Pinned fastlane and the Play service account, checked before anything is asked of or sent to the store."""
    fastlane_check()
    return require("PLAY_SERVICE_ACCOUNT_JSON")


def play(aab, track, release_name=None):
    """Upload the bundle of com.diid.stayflow to one Play track as a completed release.

    Production uses the track of the verified manifest. The staging lane (frontend/tooling/ci/release) uses
    `internal`, whose release has no staged rollout, and names the release so testers can tell it from production.
    """
    if not PLAY_TRACK.fullmatch(track):
        raise ValueError("Invalid Google Play track")
    key = play_ready()
    with tempfile.TemporaryDirectory(prefix="stayflow-store-auth-") as temporary:
        credential = private_file(Path(temporary), "play.json", key, encoded=False)
        # supply (fastlane 2.241.1) has no release_name option and refuses unknown ones before uploading;
        # `version_name` is what it sends as the Play release name. The bundle keeps its own versionName.
        name = ["version_name:" + release_name] if release_name else []
        run(["fastlane", "run", "upload_to_play_store", "json_key:" + str(credential),
             "package_name:com.diid.stayflow", "aab:" + str(aab),
             "track:" + track, "release_status:completed", *name, "skip_upload_metadata:true",
             "skip_upload_images:true", "skip_upload_screenshots:true", "skip_upload_changelogs:true"], env=fastlane_env())


def play_has_build(version_code):
    """Whether Google Play already holds a bundle of com.diid.stayflow with this versionCode.

    A versionCode that was ever uploaded to the app can never be uploaded again, so the app's bundle list answers
    "was this build delivered". It is read through a throwaway edit (the API has no read outside one), which is
    deleted afterwards; the service account only needs the access fastlane already uses.
    """
    version_code = android_version_code(str(version_code))
    config = json.loads(require("PLAY_SERVICE_ACCOUNT_JSON"))
    if not isinstance(config, dict) or not all(isinstance(config.get(key), str) and config[key].strip()
                                                for key in ("client_email", "private_key")):
        raise ValueError("Google Play service account email/private key missing")
    token = google_token(config, PLAY_SCOPE)
    edit = urllib.parse.quote(str(http(f"{PLAY_API}/edits", token, b"{}", method="POST")["id"]), safe="")
    try:
        bundles = http(f"{PLAY_API}/edits/{edit}/bundles", token).get("bundles", [])
    finally:
        try:
            http(f"{PLAY_API}/edits/{edit}", token, method="DELETE")
        except StoreApiError:
            pass  # An unused edit expires by itself; it must not hide the answer or the real failure.
    return any(str(bundle.get("versionCode")) == str(version_code) for bundle in bundles)


def testflight_key():
    return {"key_id": require("ASC_KEY_ID"), "issuer_id": require("ASC_ISSUER_ID"),
            "key": require("ASC_PRIVATE_KEY"), "in_house": False}


def testflight_ready():
    """Pinned fastlane and the App Store Connect key, checked before anything is asked of or sent to the store."""
    fastlane_check()
    return testflight_key()


def der_to_raw(signature, size=32):
    """The two integers of an ASN.1 DER ECDSA signature as the fixed-width r || s that JWT ES256 requires."""
    # SEQUENCE header: one length byte, or 0x81 and one more for a long form (P-256 signatures reach 72 bytes).
    if len(signature) < 8 or signature[0] != 0x30 or signature[1] > 0x81:
        raise ValueError("Unexpected ECDSA signature encoding")
    index = 3 if signature[1] == 0x81 else 2
    parts = []
    for _ in range(2):
        if index + 2 > len(signature) or signature[index] != 0x02 or signature[index + 1] >= 0x80:
            raise ValueError("Unexpected ECDSA signature encoding")
        length = signature[index + 1]
        value = signature[index + 2:index + 2 + length].lstrip(b"\x00")
        if len(value) > size or index + 2 + length > len(signature):
            raise ValueError("Unexpected ECDSA signature size")
        parts.append(value.rjust(size, b"\x00"))
        index += 2 + length
    return b"".join(parts)


def asc_token(key_id, issuer_id, key):
    """App Store Connect API token: ES256 JWT, valid for 10 minutes, signed with the team's API key."""
    now = int(time.time())
    header = {"alg": "ES256", "kid": key_id, "typ": "JWT"}
    claims = {"iss": issuer_id, "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"}
    message = b64url(json.dumps(header).encode()) + "." + b64url(json.dumps(claims).encode())
    return message + "." + b64url(der_to_raw(openssl_sign(key.replace("\\n", "\n"), message)))


def asc_app(bundle=IOS_BUNDLE):
    """The App Store Connect token and the app id of the application with this bundle id (default com.diid.stayflow)."""
    key = testflight_key()
    token = asc_token(key["key_id"], key["issuer_id"], key["key"])
    # Apple matches filter[bundleId] by prefix (com.diid.stayflow also returns com.diid.stayflow.dev); keep the exact bundle id.
    found = http(f"{ASC_API}/apps?" + urllib.parse.urlencode({"filter[bundleId]": bundle, "limit": 200}), token)["data"]
    apps = [app for app in found if app.get("attributes", {}).get("bundleId") == bundle]
    if len(apps) != 1:
        raise ValueError(f"App Store Connect does not have exactly one app {bundle}")
    return token, str(apps[0]["id"])


def testflight_builds(build_number, version, bundle=IOS_BUNDLE):
    """The App Store Connect token, app id of the application `bundle`, and its builds with this build number and version."""
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", str(build_number)) or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", str(version)):
        raise ValueError("Invalid TestFlight build number or version")
    token, app = asc_app(bundle)
    query = urllib.parse.urlencode({"filter[app]": app, "filter[version]": build_number,
                                    "filter[preReleaseVersion.version]": version, "limit": 10})
    return token, app, http(f"{ASC_API}/builds?{query}", token)["data"]


def testflight_has_build(build_number, version, bundle=IOS_BUNDLE):
    """Whether App Store Connect already holds this build of the application `bundle`, and that it processed.

    `build_number` is the CFBundleVersion and `version` the CFBundleShortVersionString. A processed build counts as
    delivered. A build Apple is still processing cannot be uploaded again and is not usable yet, so the caller
    fails and a later rerun finds it processed; a build Apple rejected cannot be fixed by uploading the same bytes.
    """
    builds = testflight_builds(build_number, version, bundle)[2]
    if not builds:
        return False
    states = {str(build.get("attributes", {}).get("processingState")) for build in builds}
    if "VALID" in states:
        return True
    if "PROCESSING" in states:
        raise RuntimeError(f"TestFlight build {build_number} is still processing at Apple; rerun this job later")
    raise ValueError(f"TestFlight build {build_number} exists but Apple did not accept it ({', '.join(sorted(states))})")


def app_store_versions(version):
    """The App Store Connect token, app id of com.diid.stayflow, and its IOS App Store versions named `version`.

    Each row carries the version `id`, its `attributes` (`appVersionState`, `appStoreState`, `releaseType`) and the
    build attached to it: `build_id` and `build_number` (the CFBundleVersion), both None when nothing is attached.
    A state that Apple did not report raises, so a caller never mistakes an unknown state for any known one.
    """
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", str(version)):
        raise ValueError("Invalid App Store version")
    token, app = asc_app()
    query = urllib.parse.urlencode({"filter[versionString]": version, "filter[platform]": "IOS", "include": "build",
                                    "fields[appStoreVersions]": "versionString,appStoreState,appVersionState,releaseType,build",
                                    "fields[builds]": "version", "limit": 10})
    answer = http(f"{ASC_API}/apps/{app}/appStoreVersions?{query}", token)
    rows = answer.get("data")
    if not isinstance(rows, list):
        raise ValueError("App Store Connect returned no App Store version list")
    attached = {str(item.get("id")): item.get("attributes", {}).get("version")
                for item in answer.get("included", []) if item.get("type") == "builds"}
    found = []
    for row in rows:
        attributes = row.get("attributes", {})
        if "appVersionState" not in attributes and "appStoreState" not in attributes:
            raise ValueError("App Store Connect did not report the state of the App Store version")
        linked = ((row.get("relationships", {}).get("build") or {}).get("data") or {}).get("id")
        found.append({"id": str(row.get("id")), "attributes": attributes, "build_id": None if linked is None else str(linked),
                      "build_number": None if linked is None else attached.get(str(linked))})
    return token, app, found


def app_store_serves_build(build_number, version):
    """Whether the App Store itself serves this version of com.diid.stayflow with this build attached.

    Upload and TestFlight processing say nothing about that: App Store review precedes release, so installed
    iPhones can be told about an update only once the version is live. Apple reports a live version as
    `appVersionState` READY_FOR_DISTRIBUTION (`appStoreState` READY_FOR_SALE is its deprecated name); either counts.
    A failed read raises, so a caller never mistakes an unknown state for "not live" or for "live".
    """
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", str(build_number)) or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", str(version)):
        raise ValueError("Invalid App Store build number or version")
    for row in app_store_versions(version)[2]:
        attributes = row["attributes"]
        live = attributes.get("appVersionState") == "READY_FOR_DISTRIBUTION" or attributes.get("appStoreState") == "READY_FOR_SALE"
        if live and row["build_number"] == str(build_number):
            return True
    return False


def testflight(ipa, changelog=None, bundle=IOS_BUNDLE):
    """TestFlight for internal testers only, never external review. Production does not wait for processing.

    A changelog ("What to Test", used by the staging lane) can only be set once Apple has processed the
    build, so that upload waits for processing, bounded at 30 minutes.
    """
    key = testflight_ready()
    with tempfile.TemporaryDirectory(prefix="stayflow-store-auth-") as temporary:
        credential = private_file(Path(temporary), "asc.json", json.dumps(key), encoded=False)
        wait = ["skip_waiting_for_build_processing:true"] if changelog is None else [
            "changelog:" + changelog, "skip_waiting_for_build_processing:false", "wait_processing_timeout_duration:1800"]
        run(["fastlane", "run", "upload_to_testflight", "api_key_path:" + str(credential),
             "app_identifier:" + bundle, "ipa:" + str(ipa), *wait, "distribute_external:false"], env=fastlane_env())


def testflight_share(build_number, version, group=TESTFLIGHT_INTERNAL_GROUP, bundle=IOS_BUNDLE):
    """Add a processed build to the app's internal TestFlight group, so its testers get it without a manual tick.

    Adding a build the group already has changes nothing, so a rerun can always repeat this step.
    """
    token, app, builds = testflight_builds(build_number, version, bundle)
    valid = [build for build in builds if build.get("attributes", {}).get("processingState") == "VALID"]
    if len(valid) != 1:
        raise ValueError(f"TestFlight has no single processed build {build_number} to share with {group}")
    query = urllib.parse.urlencode({"filter[app]": app, "filter[name]": group, "filter[isInternalGroup]": "true", "limit": 2})
    groups = [found for found in http(f"{ASC_API}/betaGroups?{query}", token)["data"]
              if found.get("attributes", {}).get("name") == group]
    if len(groups) != 1:
        raise ValueError(f"App Store Connect does not have exactly one internal TestFlight group named {group}")
    body = json.dumps({"data": [{"type": "builds", "id": str(valid[0]["id"])}]}).encode()
    http(f'{ASC_API}/betaGroups/{groups[0]["id"]}/relationships/builds', token, body, method="POST")


def publish(app, output, manifest):
    return chrome(output, manifest) if app == "extension" else native(app, output, manifest)
