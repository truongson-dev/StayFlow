"""Append-only CI release records in Gitea Generic Packages."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import evidence as shared, gitea, outputs  # noqa: E402

from policy import APPS, CHECKS, MAX_AGE, ROOT

WEB_APPS = ("pwa", "console")
REQUIRED = {"plan", "secrets", *CHECKS}


def packages():
    """Metadata only: 60 s, at most 32 MiB (an error beyond), and no redirect ever carries the credentials."""
    return gitea.Packages(os.environ["FE_EVIDENCE_URL"], gitea.registry_auth("Package credentials required"), timeout=60,
                          oversize="Oversized package metadata", redirects=False, credential_free=True)


def file(version, name, data=None):
    if data is None:
        return packages().get(version, name)
    packages().put_once(version, name, data)
    return data


def files(version):
    return sorted((item["name"] for item in packages().files(version)), reverse=True)


def validate_record(record, identity, now=None):
    now = now or datetime.now(timezone.utc)
    if record.get("schema") != 1 or record.get("fingerprint") != identity or record.get("repository") != os.environ["REPOSITORY"]:
        raise ValueError("Frontend evidence identity mismatch")
    if not shared.within_age(record["validated_at"], now, MAX_AGE):
        raise ValueError("Frontend evidence expired or from the future")
    expected = {name: "success" for name in REQUIRED | {"image-cve", "sbom"}}
    if os.environ.get("ENABLE_MAC_TESTS", "").lower() == "false" and record.get("checks", {}).get("ios") == "skipped":
        expected["ios"] = "skipped"
    if record.get("checks") != expected:
        raise ValueError("Incomplete release validation")
    if record.get("apps") != list(APPS) or record.get("suite") != "full":
        raise ValueError("Release proof requires every app and full browser suite")
    if not shared.HEX40.fullmatch(record.get("source_sha", "")) or not record.get("run_url"):
        raise ValueError("Missing commit/run identity")
    if set(record.get("images", {})) != set(WEB_APPS) or set(record.get("sboms", {})) != set(WEB_APPS):
        raise ValueError("Missing release images or SBOMs")
    for app in WEB_APPS:
        prefix = os.environ["FE_IMAGE_PREFIX"] + "-" + app + "@sha256:"
        image = record["images"][app]
        if not shared.immutable_image(image, prefix):
            raise ValueError("Unexpected image repository or digest")
        if not shared.HEX64.fullmatch(record["sboms"][app]):
            raise ValueError("Invalid SBOM checksum")
    return record


def load_record(proof, identity):
    if not re.fullmatch(r"[0-9a-f]{64}-[0-9]{8}/record-[0-9TZ-]+-[0-9]+\.json", proof):
        raise ValueError("Invalid proof reference")
    version, name = proof.split("/")
    record = validate_record(json.loads(file(version, name)), identity)
    for app, digest in record["sboms"].items():
        data = file(version, f"{app}-sbom-{digest}.json")
        if hashlib.sha256(data).hexdigest() != digest or not shared.is_cyclonedx(data):
            raise ValueError("SBOM integrity failure")
    return record


def verify_images(record):
    shared.verify_images(record["images"].values(), os.environ["REGISTRY"], os.environ["REGISTRY_USER"],
                         os.environ["REGISTRY_TOKEN"], quiet_logout=False)


def find_record(identity):
    for version in shared.daily_versions(identity, 3):
        for name in files(version):
            if name.startswith("record-"):
                try:
                    proof = version + "/" + name
                    record = load_record(proof, identity)
                    verify_images(record)
                    return proof
                except (ValueError, KeyError, TypeError, subprocess.CalledProcessError):
                    continue
    return ""


def publish():
    results = json.loads(os.environ["CHECK_RESULTS"])
    expected = {name: "success" for name in REQUIRED}
    if os.environ.get("ENABLE_MAC_TESTS", "").lower() == "false":
        expected["ios"] = "skipped"
    if set(results) != REQUIRED or any(results[name].get("result") != expected[name] for name in REQUIRED):
        raise ValueError("Only complete successful release checks may publish proof")
    now = datetime.now(timezone.utc)
    identity = os.environ["FINGERPRINT"]
    version = identity + "-" + now.strftime("%Y%m%d")
    reports = ROOT / "frontend/test-results/ci/images"
    record = {"schema": 1, "fingerprint": identity, "repository": os.environ["REPOSITORY"],
              "source_sha": os.environ["SOURCE_SHA"], "run_url": os.environ["RUN_URL"],
              "validated_at": now.isoformat(), "apps": list(APPS), "suite": "full",
              "checks": {**expected, "image-cve": "success", "sbom": "success"}, "images": {}, "sboms": {}}
    for app in WEB_APPS:
        record["images"][app] = (reports / f"{app}.digest").read_text().strip()
        data = (reports / f"{app}-sbom.json").read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        record["sboms"][app] = digest
        file(version, f"{app}-sbom-{digest}.json", data)
    validate_record(record, identity)
    verify_images(record)
    name = "record-" + now.strftime("%Y%m%dT%H%M%SZ") + "-" + os.environ["GITHUB_RUN_ID"] + ".json"
    file(version, name, json.dumps(record, sort_keys=True).encode())
    return version + "/" + name

if __name__ == "__main__":
    command = sys.argv[1]
    if command == "release":
        proof = os.environ.get("PROOF", "") or publish()
        record = load_record(proof, os.environ["FINGERPRINT"])
        verify_images(record)
        outputs.write(proof=proof)
    else:
        raise ValueError("Usage: evidence.py release")
