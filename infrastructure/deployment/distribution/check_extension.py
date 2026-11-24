"""Read Chrome listing status without building, uploading or publishing."""
import json
import re
import sys

from core import require
from publish import StoreApiError, google_token, http


def check():
    publisher = require("CWS_PUBLISHER_ID")
    item = require("CWS_EXTENSION_ID")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", publisher) or not re.fullmatch(r"[a-p]{32}", item):
        raise ValueError("Invalid Chrome publisher/item identity")
    try:
        config = json.loads(require("CWS_SERVICE_ACCOUNT_JSON"))
    except json.JSONDecodeError:
        raise ValueError("CWS_SERVICE_ACCOUNT_JSON must contain valid JSON") from None
    if not isinstance(config, dict) or config.get("type") != "service_account":
        raise ValueError("Chrome credentials must be a service account")
    if not all(isinstance(config.get(key), str) and config[key].strip()
               for key in ("client_email", "private_key")):
        raise ValueError("Chrome service account email/private key missing")

    try:
        token = google_token(config)
    except StoreApiError as error:
        error.phase = "authentication"
        raise
    name = f"publishers/{publisher}/items/{item}"
    try:
        result = http(f"https://chromewebstore.googleapis.com/v2/{name}:fetchStatus", token)
    except StoreApiError as error:
        error.phase = "listing-access"
        raise
    if result.get("name") != name or result.get("itemId") != item:
        raise ValueError("Chrome returned a different item identity")

    # Whitelist the evidence: never print raw Google responses or credentials.
    report = {"check": "read-access-confirmed", "item_id": item}
    for source, target in (("publishedItemRevisionStatus", "published"),
                           ("submittedItemRevisionStatus", "submitted")):
        revision = result.get(source, {})
        report[target] = {
            "state": revision.get("state", "not-reported"),
            "versions": sorted({channel["crxVersion"]
                                for channel in revision.get("distributionChannels", [])
                                if isinstance(channel.get("crxVersion"), str)}),
        }
    return report


def main():
    try:
        report = check()
    except Exception as error:
        # Exceptions from credential parsing/network tools must not expose key material.
        status = re.search(r"HTTP ([1-5][0-9]{2})", str(error))
        detail = f", HTTP {status[1]}" if status else ""
        if isinstance(error, StoreApiError):
            detail += f", {error.reason}, phase={error.phase}"
        print(f"Chrome connection check failed ({type(error).__name__}{detail}); "
              "verify service account, Web Store API and publisher/item access.", file=sys.stderr)
        return 1
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("Read access verified. Upload permission and draft delivery remain unverified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
