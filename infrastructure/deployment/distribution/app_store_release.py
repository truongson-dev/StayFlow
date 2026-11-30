"""App Store lifecycle of the production iOS build, the counterpart of Chrome's `extension_release.py`.

The upload receipt (`receipt.json`, state `uploaded-processing-pending`) stays immutable: it proves the IPA reached
Apple. Everything after it is a separate, write-once piece of evidence beside it in the ledger:

    app-store-submitted.json   the version carries the release note and the build and is in App Store review
    app-store-released.json    the App Store serves the build and the update notice was sent to the backend

`advance` takes a delivered IPA to "submitted"; `publish_notice` announces it once Apple has released it (CD
Distribution calls both, the scheduled `CD iOS Update Notice` only the second). Every step reads before it writes and
treats "already done" as success, so a rerun after any failure continues instead of failing or duplicating.
"""
from contextlib import contextmanager
import hashlib
import json
import time
import urllib.parse

from core import encode
from publish import ASC_API, StoreApiError, app_store_versions, asc_app, http, testflight_builds
from release_notice import announce

RECEIPT_STATE = "uploaded-processing-pending"
SUBMITTED, RELEASED = "app-store-submitted.json", "app-store-released.json"
# Apple finishes processing an upload in minutes; 45 minutes is far past normal and still inside the CD job's 90.
PROCESSING_TIMEOUT, POLL_SECONDS = 45 * 60, 60

# Version states (`appVersionState`, and its deprecated twin `appStoreState`) by what they mean for this lane.
OPEN_STATES = {"PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW"}
SUBMITTED_STATES = {"WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_APPLE_RELEASE", "PENDING_DEVELOPER_RELEASE",
                    "PROCESSING_FOR_DISTRIBUTION", "PROCESSING_FOR_APP_STORE", "ACCEPTED", "READY_FOR_DISTRIBUTION",
                    "READY_FOR_SALE"}
ATTENTION_STATES = {"REJECTED", "METADATA_REJECTED", "DEVELOPER_REJECTED", "INVALID_BINARY", "WAITING_FOR_EXPORT_COMPLIANCE",
                    "DEVELOPER_REMOVED_FROM_SALE", "REMOVED_FROM_SALE", "REPLACED_WITH_NEW_VERSION", "PENDING_CONTRACT"}
LIVE_STATES = {"READY_FOR_DISTRIBUTION", "READY_FOR_SALE"}


def pause(seconds):
    time.sleep(seconds)


def now():
    return time.monotonic()


@contextmanager
def at(step):
    """Name the step of a failed App Store call; only the provider's status and enum code leave the adapter."""
    try:
        yield
    except StoreApiError as error:
        raise RuntimeError(f"App Store {step} failed (HTTP {error.status}, {error.reason}); everything before it stands, "
                           "rerun to continue") from None


def judge(row):
    """(kind, states, live) of an App Store version row: kind is `open`, `submitted` or `attention`."""
    states = sorted({row["attributes"][key] for key in ("appVersionState", "appStoreState") if row["attributes"].get(key)})
    if not states:
        raise ValueError("App Store Connect did not report the state of the App Store version")
    kinds = set()
    for state in states:
        if state in ATTENTION_STATES:
            kinds.add("attention")
        elif state in SUBMITTED_STATES:
            kinds.add("submitted")
        elif state in OPEN_STATES:
            kinds.add("open")
        else:
            raise ValueError(f"App Store Connect reports the unrecognized version state {state}; not guessing what it means")
    if "attention" in kinds:
        kind = "attention"
    elif len(kinds) == 1:
        kind = next(iter(kinds))
    else:
        raise ValueError(f"App Store Connect reports contradicting version states ({', '.join(states)})")
    return kind, states, bool(LIVE_STATES & set(states))


def single(rows, version):
    if len(rows) > 1:
        raise ValueError(f"App Store Connect lists {len(rows)} iOS versions named {version}; resolve them in App Store Connect")
    return rows[0] if rows else None


def refuse(version, states):
    return ValueError(f"App Store version {version} is {', '.join(states)}: it needs the developer in App Store Connect "
                      "(fix what Apple names, then ship a new version or build)")


def processed_build(build_number, version):
    """The one processed build of this number and version; waits (bounded) for Apple to finish processing it."""
    deadline = now() + PROCESSING_TIMEOUT
    while True:
        with at("build lookup"):
            builds = testflight_builds(build_number, version)[2]
        states = {str(build.get("attributes", {}).get("processingState")) for build in builds}
        valid = [build for build in builds if build.get("attributes", {}).get("processingState") == "VALID"]
        if len(valid) == 1:
            return valid[0]
        if len(valid) > 1:
            raise ValueError(f"App Store Connect lists {len(valid)} processed builds {build_number} of {version}")
        if builds and "PROCESSING" not in states:
            raise ValueError(f"Apple did not accept build {build_number} of {version} ({', '.join(sorted(states))}); "
                             "uploading the same bytes again cannot fix it")
        if now() >= deadline:
            raise RuntimeError(f"Apple has not finished processing build {build_number} of {version} within "
                               f"{PROCESSING_TIMEOUT // 60} minutes; the upload stands, rerun CD to keep waiting")
        pause(POLL_SECONDS)


def require_export_compliance(build, build_number):
    answer = build.get("attributes", {}).get("usesNonExemptEncryption")
    if answer is not False:
        raise ValueError(f"Build {build_number} did not answer export compliance with 'no non-exempt encryption' "
                         f"(usesNonExemptEncryption is {answer!r}). The IPA must carry ITSAppUsesNonExemptEncryption=false "
                         "(frontend/app/mobile/app.json ios.config.usesNonExemptEncryption); CD never patches it. "
                         "Fix the source and ship a new build number")


def body(kind, identifier=None, attributes=None, relationships=None):
    data = {"type": kind}
    if identifier is not None:
        data["id"] = identifier
    if attributes is not None:
        data["attributes"] = attributes
    if relationships is not None:
        data["relationships"] = relationships
    return json.dumps({"data": data}).encode()


def link(kind, identifier):
    return {"data": {"type": kind, "id": identifier}}


def find_or_create_version(token, app, version):
    with at("version lookup"):
        row = single(app_store_versions(version)[2], version)
    if row is not None:
        return row
    created = body("appStoreVersions", attributes={"platform": "IOS", "versionString": version, "releaseType": "AFTER_APPROVAL"},
                   relationships={"app": link("apps", app)})
    try:
        with at("version creation"):
            http(f"{ASC_API}/appStoreVersions", token, created, method="POST")
    except RuntimeError:
        # A lost response leaves the version created: a failed POST is only an error if the version is still not there.
        with at("version lookup"):
            row = single(app_store_versions(version)[2], version)
        if row is None:
            raise
        return row
    with at("version lookup"):
        row = single(app_store_versions(version)[2], version)
    if row is None:
        raise ValueError(f"App Store Connect created version {version} but does not list it yet; rerun to continue")
    return row


def set_whats_new(token, version_id, note):
    """The same note on every localization of the version (Apple copies the previous version's locales)."""
    query = urllib.parse.urlencode({"fields[appStoreVersionLocalizations]": "locale,whatsNew", "limit": 200})
    with at("localization lookup"):
        localizations = http(f"{ASC_API}/appStoreVersions/{version_id}/appStoreVersionLocalizations?{query}", token)["data"]
    if not localizations:
        raise ValueError("The App Store version has no localization to carry the release note; add one in App Store Connect")
    for localization in localizations:
        if localization.get("attributes", {}).get("whatsNew") == note:
            continue
        with at(f"release note update ({localization.get('attributes', {}).get('locale')})"):
            http(f"{ASC_API}/appStoreVersionLocalizations/{localization['id']}", token,
                 body("appStoreVersionLocalizations", localization["id"], {"whatsNew": note}), method="PATCH")


def submit_for_review(token, app, version_id):
    """Put the version into one review submission and send it to Apple; reuses an unsent submission of ours."""
    query = urllib.parse.urlencode({"filter[platform]": "IOS", "filter[state]": "READY_FOR_REVIEW", "include": "items",
                                    "fields[reviewSubmissionItems]": "appStoreVersion", "limit": 10})
    with at("review submission lookup"):
        answer = http(f"{ASC_API}/apps/{app}/reviewSubmissions?{query}", token)
    items = {str(item["id"]): ((item.get("relationships", {}).get("appStoreVersion") or {}).get("data") or {}).get("id")
             for item in answer.get("included", []) if item.get("type") == "reviewSubmissionItems"}
    ours, empty = None, None
    for submission in answer.get("data", []):
        held = [items.get(str(entry["id"])) for entry in (submission.get("relationships", {}).get("items") or {}).get("data", [])]
        if any(version != version_id for version in held):
            raise ValueError("Another unsent App Store review submission holds other items; send or delete it in App Store Connect first")
        if held:
            ours = ours or submission["id"]
        else:
            empty = empty or submission["id"]
    submission_id = ours or empty
    if submission_id is None:
        with at("review submission creation"):
            created = http(f"{ASC_API}/reviewSubmissions", token,
                           body("reviewSubmissions", attributes={"platform": "IOS"}, relationships={"app": link("apps", app)}),
                           method="POST")
        submission_id = created["data"]["id"]
    if ours is None:
        with at("review submission item"):
            http(f"{ASC_API}/reviewSubmissionItems", token,
                 body("reviewSubmissionItems", relationships={"reviewSubmission": link("reviewSubmissions", submission_id),
                                                              "appStoreVersion": link("appStoreVersions", version_id)}),
                 method="POST")
    with at("review submission"):
        http(f"{ASC_API}/reviewSubmissions/{submission_id}", token,
             body("reviewSubmissions", submission_id, {"submitted": True}), method="PATCH")


def submit(build_number, version, note):
    """Everything between "Apple holds the IPA" and "the version is in App Store review"; idempotent."""
    build = processed_build(build_number, version)
    require_export_compliance(build, build_number)
    token, app = asc_app()
    row = find_or_create_version(token, app, version)
    kind, states, _ = judge(row)
    if kind == "attention":
        raise refuse(version, states)
    if kind == "submitted":
        if row["build_id"] != str(build["id"]):
            raise ValueError(f"App Store version {version} is already {', '.join(states)} with build {row['build_number']}, "
                             f"not build {build_number}; Apple allows no replacement")
        return "already-submitted"
    if row["attributes"].get("releaseType") != "AFTER_APPROVAL":
        with at("release type update"):
            http(f"{ASC_API}/appStoreVersions/{row['id']}", token,
                 body("appStoreVersions", row["id"], {"releaseType": "AFTER_APPROVAL"}), method="PATCH")
    set_whats_new(token, row["id"], note)
    if row["build_id"] != str(build["id"]):
        with at("build attachment"):
            http(f"{ASC_API}/appStoreVersions/{row['id']}/relationships/build", token,
                 body("builds", str(build["id"])), method="PATCH")
    submit_for_review(token, app, row["id"])
    with at("version lookup"):
        sent = single(app_store_versions(version)[2], version)
    if sent is None or judge(sent)[0] != "submitted":
        raise RuntimeError(f"Apple has not yet reported App Store version {version} as submitted; rerun to continue")
    return "submitted"


def release_state(build_number, version):
    """(live, states) of the submitted version; anything that needs the developer raises with Apple's state."""
    row = single(app_store_versions(version)[2], version)
    if row is None:
        raise ValueError(f"App Store Connect has no iOS version {version}, which was submitted for review")
    kind, states, live = judge(row)
    if kind == "attention":
        raise refuse(version, states)
    if kind == "open":
        raise ValueError(f"App Store version {version} is {', '.join(states)}: its review submission was withdrawn or not "
                         "registered; rerun CD Distribution to submit it again")
    if row["build_number"] != str(build_number):
        raise ValueError(f"App Store version {version} carries build {row['build_number']}, not the sealed build {build_number}")
    if "PENDING_DEVELOPER_RELEASE" in states:
        raise ValueError(f"App Store version {version} is PENDING_DEVELOPER_RELEASE: approved but waiting for a manual "
                         "release, though it was meant to release automatically (AFTER_APPROVAL); release it in App Store Connect")
    return live, states


def evidence(receipt, state, **extra):
    return encode({**{key: receipt[key] for key in ("app", "key", "version", "build", "source")}, "state": state, **extra})


def publish_notice(ledger, receipt):
    """Tell the backend about a submitted build once the App Store serves it; writes `app-store-released.json` after."""
    outcome = {key: receipt[key] for key in ("app", "key", "version", "build", "source")}
    if ledger.read(receipt["key"], RELEASED) is not None:
        return {**outcome, "state": "released", "notice": "already-published"}
    live, states = release_state(receipt["build"], receipt["version"])
    if not live:
        print(f"::notice::iOS {receipt['version']} (build {receipt['build']}) is {', '.join(states)} at Apple. The update notice is "
              "sent by CD iOS Update Notice once the App Store serves it.")
        return {**outcome, "state": "submitted-for-review", "notice": "awaiting-app-store-release"}
    notice = announce("ios", receipt)
    # The notice is final either way: published, or withdrawn by an Administrator, whom no rerun may override.
    ledger.put(receipt["key"], RELEASED, evidence(receipt, "released"))
    return {**outcome, "state": "released", "notice": notice}


def advance(ledger, receipt, note):
    """Take an uploaded IPA to App Store review (once), then announce it if the App Store already serves it."""
    if receipt.get("app") != "ios" or receipt.get("state") != RECEIPT_STATE:
        raise ValueError("Expected a verified iOS upload receipt")
    manifest = {key: value for key, value in receipt.items() if key != "state"}
    if ledger.read(receipt["key"], "manifest.json") != encode(manifest):
        raise ValueError("iOS upload receipt does not match the immutable manifest")
    if ledger.read(receipt["key"], SUBMITTED) is None:
        submit(receipt["build"], receipt["version"], note)
        ledger.put(receipt["key"], SUBMITTED, evidence(receipt, "submitted-for-review",
                                                       release_note_sha256=hashlib.sha256(note.encode()).hexdigest()))
    return publish_notice(ledger, receipt)


def pending_notice(ledger):
    """The newest iOS receipt if it is submitted to review and its update notice was not sent yet, else None."""
    receipt = ledger.previous()
    if receipt is None or ledger.read(receipt["key"], SUBMITTED) is None or ledger.read(receipt["key"], RELEASED) is not None:
        return None
    return receipt
