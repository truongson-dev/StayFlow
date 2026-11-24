"""Tell the production backend which build a store now carries, so installed apps can offer the update.

The backend keeps one update policy per platform (configuration context, `app_update_policies`). CD publishes the
sealed version and build of each app after its store upload (the extension after its Chrome Web Store submission);
without a URL the backend points devices at the production store listing. The extension's build is its sealed manifest
version `X.Y.Z`, exactly what the Web Store serves. The call is idempotent: the same build again changes nothing and
keeps an Administrator's notes or withdrawal.

Android and the extension are announced once their store holds the build. An iPhone is told only when the App Store
serves it: the IPA goes through Apple's review first, so until then the notice waits and the scheduled
`CD iOS Update Notice` (app_store_release.publish_notice) publishes it once Apple has released the build.
"""
import json
from pathlib import Path
import sys
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib.http_client import NoRedirect  # noqa: E402

from core import require
from publish import app_store_serves_build

PLATFORMS = {"android": "ANDROID", "ios": "IOS", "extension": "EXTENSION"}
PATH = "/api/configuration/app-updates/releases/"
# The production origin sits behind Cloudflare, whose bot check answers 403 to urllib's default `Python-urllib/X.Y`
# agent before the request reaches the backend; CD names itself instead.
USER_AGENT = "StayFlow-Distribution/1 (+https://room.diid.vn)"


def announce(app, manifest):
    """One PUT with the sealed version and build; any failure stops CD so a rerun publishes it.

    iOS first asks the App Store whether it serves this build; if not, nothing is sent. A failed read stops CD.
    """
    platform = PLATFORMS[app]
    if app == "ios" and not app_store_serves_build(manifest["build"], manifest["version"]):
        print(f"::notice::The iOS update notice for {manifest['version']} (build {manifest['build']}) waits for the "
              "App Store release. CD iOS Update Notice publishes it once Apple has released it.")
        return "awaiting-app-store-release"
    token = require("APP_RELEASE_PUBLISH_TOKEN")
    origin = require("DISTRIBUTION_API_ORIGIN").rstrip("/")
    body = json.dumps({"version": manifest["version"], "build": manifest["build"]}).encode()
    request = urllib.request.Request(origin + PATH + platform, data=body, method="PUT",
                                     headers={"Content-Type": "application/json", "Authorization": "Bearer " + token,
                                              "User-Agent": USER_AGENT})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as response:
            policy = json.loads(response.read(65536))
    except urllib.error.HTTPError as error:
        error.close()
        raise RuntimeError(f"Release notice for {platform} failed (HTTP {error.code}); the store upload stands. "
                           "Check APP_RELEASE_PUBLISH_TOKEN on the backend and in CD, then rerun CD") from None
    except (urllib.error.URLError, OSError) as error:
        raise RuntimeError(f"Release notice for {platform} could not reach the backend ({type(error).__name__}); "
                           "the store upload stands, rerun CD") from None
    if policy.get("platform") != platform or policy.get("build") != manifest["build"]:
        raise RuntimeError(f"Release notice for {platform} was not stored as build {manifest['build']}")
    return "published" if policy.get("published") else "withdrawn-by-admin"
