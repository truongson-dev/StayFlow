"""Checks every CI record and pin shares: hex identities, freshness, immutable images, daily versions, image presence."""
from datetime import datetime, timedelta, timezone
import json
import re
import subprocess
import time

HEX40 = re.compile(r"[0-9a-f]{40}")
HEX64 = re.compile(r"[0-9a-f]{64}")
MANIFEST_RETRY_DELAYS = (2, 4, 8, 16, 30)


def immutable_image(image, prefix):
    """`<prefix><64 hex digest>`: an image named by content, from the expected repository."""
    return isinstance(image, str) and image.startswith(prefix) and bool(HEX64.fullmatch(image[len(prefix):]))


def within_age(validated_at, now, max_age):
    """True when the ISO timestamp is not in the future and not older than `max_age` seconds."""
    return 0 <= (now - datetime.fromisoformat(validated_at)).total_seconds() <= max_age


def daily_versions(identity, days, now=None):
    """`<identity>-<YYYYMMDD>` for today and the days before it, newest first: the bounded lookup of evidence."""
    now = now or datetime.now(timezone.utc)
    return [identity + "-" + (now - timedelta(days=day)).strftime("%Y%m%d") for day in range(days)]


def is_cyclonedx(sbom):
    return json.loads(sbom).get("bomFormat") == "CycloneDX"


def verify_images(images, registry, user, token, quiet_logout=True):
    """Every image must exist after a bounded retry for the registry's post-push visibility delay."""
    subprocess.run(["docker", "login", registry, "--username", user, "--password-stdin"],
                   input=token, text=True, check=True, stdout=subprocess.DEVNULL)
    try:
        for image in images:
            # The Gitea registry is plain HTTP; the client-side manifest command ignores daemon insecure-registries.
            command = ["docker", "manifest", "inspect", "--insecure", image]
            for attempt in range(len(MANIFEST_RETRY_DELAYS) + 1):
                try:
                    subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
                    break
                except subprocess.CalledProcessError:
                    if attempt == len(MANIFEST_RETRY_DELAYS):
                        raise
                    delay = MANIFEST_RETRY_DELAYS[attempt]
                    print(f"Registry manifest is not visible yet; retrying in {delay}s "
                          f"({attempt + 2}/{len(MANIFEST_RETRY_DELAYS) + 1})", flush=True)
                    time.sleep(delay)
    finally:
        subprocess.run(["docker", "logout", registry], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL if quiet_logout else None)
