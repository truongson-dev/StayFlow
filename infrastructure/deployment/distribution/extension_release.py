"""Chrome review lifecycle. Upload receipts remain immutable and separate from publication."""
import hashlib
import json
import os
import re

from core import encode, require
from publish import google_token, http


def item_name():
    publisher, item = require("CWS_PUBLISHER_ID"), require("CWS_EXTENSION_ID")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", publisher) or not re.fullmatch(r"[a-p]{32}", item):
        raise ValueError("Invalid Chrome publisher/item identity")
    return f"publishers/{publisher}/items/{item}"


def connection():
    return item_name(), google_token(json.loads(require("CWS_SERVICE_ACCOUNT_JSON")))


def fetch(name, token):
    result = http(f"https://chromewebstore.googleapis.com/v2/{name}:fetchStatus", token)
    if result.get("name") != name or result.get("itemId") != name.split("/")[-1]:
        raise ValueError("Chrome returned a different item identity")
    if result.get("takenDown") or result.get("warned"):
        raise ValueError("Chrome policy action requires attention in Developer Dashboard")
    return result


def versions(revision):
    return {channel.get("crxVersion") for channel in revision.get("distributionChannels", [])}


def version_number(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]+(\.[0-9]+){0,3}", value):
        raise ValueError("Chrome revision version is invalid")
    parts = tuple(map(int, value.split(".")))
    return parts + (0,) * (4 - len(parts))


def older_terminal(revision, expected):
    values = versions(revision)
    return (revision.get("state") in ("REJECTED", "CANCELLED") and bool(values)
            and all(version_number(value) < version_number(expected) for value in values))


def observed(status, expected):
    published = status.get("publishedItemRevisionStatus", {})
    submitted = status.get("submittedItemRevisionStatus", {})
    if expected in versions(published):
        if published.get("state") == "PUBLISHED":
            return "published"
        if published.get("state") == "PUBLISHED_TO_TESTERS":
            return "published-to-testers"
    if expected in versions(submitted):
        state = submitted.get("state")
        if state == "PENDING_REVIEW":
            return "pending-review"
        if state in ("REJECTED", "CANCELLED", "STAGED"):
            raise ValueError(f"Chrome submission is {state}; inspect Developer Dashboard before continuing")
        raise ValueError("Chrome submitted revision has an unrecognized state; not confirmed published")
    if submitted and not older_terminal(submitted, expected):
        raise ValueError("Chrome has another or unidentified submission; refusing to replace it")
    return None


def advance(ledger, receipt):
    """Read before every mutation; a lost publish response never causes a blind resend."""
    if receipt.get("app") != "extension" or receipt.get("state") != "uploaded-draft":
        raise ValueError("Expected a verified Chrome upload receipt")
    if receipt.get("chrome_item") != item_name():
        raise ValueError("Chrome upload receipt has no matching store identity; cannot submit a legacy or different target")
    manifest = {key: value for key, value in receipt.items() if key not in ("state", "chrome_item")}
    if ledger.read(receipt["key"], "manifest.json") != encode(manifest):
        raise ValueError("Chrome upload receipt does not match the immutable manifest")
    name, token = connection()
    attempt = encode({"name": name, "version": receipt["version"],
                      "manifest_sha256": hashlib.sha256(encode(manifest)).hexdigest(),
                      "publishType": "DEFAULT_PUBLISH"})
    prior = ledger.read(receipt["key"], "publish-attempt.json")
    if prior is not None and prior != attempt:
        raise ValueError("Chrome publish attempt identity mismatch")

    def result(state):
        evidence = {"app": "extension", "key": receipt["key"], "version": receipt["version"],
                    "source": receipt["source"], "name": name, "state": state}
        if state in ("published", "published-to-testers"):
            ledger.put(receipt["key"], state + ".json", encode(evidence))
        return evidence

    state = observed(fetch(name, token), receipt["version"])
    if state:
        return result(state)
    if prior is not None and os.environ.get("DISTRIBUTION_PUBLISH_RETRY_ACK") != hashlib.sha256(attempt).hexdigest():
        raise ValueError("Previous Chrome publish outcome is uncertain; inspect the store before manual dispatch "
                         "with publish_retry_ack=" + hashlib.sha256(attempt).hexdigest())
    # Persist and read back the marker before sending. Do not overwrite on retry.
    ledger.put(receipt["key"], "publish-attempt.json", attempt)
    response = http(f"https://chromewebstore.googleapis.com/v2/{name}:publish", token,
                    encode({"publishType": "DEFAULT_PUBLISH", "skipReview": False,
                            "blockOnWarnings": True}))
    if response.get("name") != name or response.get("itemId") != name.split("/")[-1]:
        raise ValueError("Chrome publish returned a different item identity")
    if response.get("state") not in ("PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS"):
        raise ValueError("Chrome did not confirm submission; inspect Developer Dashboard")
    # Publish does not echo a version. Confirm through fetchStatus instead of claiming
    # a successful POST means this particular version has reached users.
    state = observed(fetch(name, token), receipt["version"])
    return result(state or "submission-awaiting-confirmation")


def before_upload(expected):
    name, token = connection()
    status = fetch(name, token)
    submitted = status.get("submittedItemRevisionStatus")
    if submitted and not older_terminal(submitted, expected):
        raise ValueError("Chrome has an existing submission; resolve it before uploading another version")
    published = versions(status.get("publishedItemRevisionStatus", {}))
    for value in published:
        if version_number(value) >= version_number(expected):
            raise ValueError("Chrome version is already published or newer; refusing upload")
