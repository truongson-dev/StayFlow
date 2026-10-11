"""Publish and verify backend CI records in Gitea Generic Packages.

A record is uploaded LAST, after its image and SBOM, and never overwritten.
Registry/package write access is the trust boundary; this is not a signed attestation.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sys
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import evidence as shared, gitea, http_client, outputs  # noqa: E402

from policy import MAX_AGE_SECONDS, SCHEMA, SOURCE_CHECKS

# Checks a develop-derived release image does not repeat.
INHERITED_CHECKS = (*SOURCE_CHECKS, "secrets")


# Package transport: authenticated, append-only storage. Reads wait 30 s, keep at most 32 MiB and follow redirects.

def packages():
    return gitea.Packages(os.environ["EVIDENCE_URL"], gitea.registry_auth(), timeout=30, limit=32 * http_client.MIB)


def _package_file(version, name):
    return packages().get(version, name)


def _package_files(version):
    return sorted((item["name"] for item in packages().files(version)), reverse=True)


def _put_once(version, name, data):
    # Concurrent publication is fine only when the immutable file agrees.
    packages().put_once(version, name, data, differs=lambda: ValueError(f"Existing evidence differs: {version}/{name}"))


# Evidence: input identity, freshness, integrity and image availability

def validate_record(record, identity, now=None):
    now = now or datetime.now(timezone.utc)
    if not isinstance(record, dict):
        raise ValueError("Evidence must be a JSON object")
    if record.get("schema") != SCHEMA or record.get("fingerprint") != identity:
        raise ValueError("Evidence schema or backend fingerprint mismatch")
    if record.get("repository") != os.environ["REPOSITORY"]:
        raise ValueError("Evidence belongs to another repository")
    if not shared.within_age(record["validated_at"], now, MAX_AGE_SECONDS):
        raise ValueError("Evidence is expired or dated in the future")
    required = set(SOURCE_CHECKS) | {"branch-policy", "secrets", "image-cve", "sbom"}
    expected = {key: "success" for key in required}
    if "inherited_from" in record:
        # Source checks ran on protected develop; the commit must be named, never implied.
        if not shared.HEX40.fullmatch(str(record["inherited_from"])):
            raise ValueError("Invalid inherited develop commit")
        expected.update({key: "inherited" for key in INHERITED_CHECKS})
    if record.get("checks") != expected:
        raise ValueError("Evidence does not prove every required check passed")
    if not shared.HEX40.fullmatch(record.get("source_sha", "")):
        raise ValueError("Invalid evidence source commit")
    prefix = os.environ["IMAGE_REPOSITORY"] + "@sha256:"
    image = record.get("image", "")
    if not shared.immutable_image(image, prefix):
        raise ValueError("Invalid immutable image reference")
    for key in ("jar_sha256", "sbom_sha256"):
        if not shared.HEX64.fullmatch(record.get(key, "")):
            raise ValueError(f"Invalid {key}")
    if not record.get("run_url"):
        raise ValueError("Missing CI run reference")
    return record


def load_record(proof, identity):
    version, name = proof.split("/", 1)
    record = validate_record(json.loads(_package_file(version, name)), identity)
    sbom = _package_file(version, "sbom-" + record["sbom_sha256"] + ".json")
    if hashlib.sha256(sbom).hexdigest() != record["sbom_sha256"]:
        raise ValueError("SBOM checksum mismatch")
    if not shared.is_cyclonedx(sbom):
        raise ValueError("Missing CycloneDX SBOM")
    return record


def verify_image(image):
    shared.verify_images([image], os.environ["REGISTRY"], os.environ["REGISTRY_USER"], os.environ["REGISTRY_TOKEN"])


def find_record(identity, rejected=None):
    # Bounded daily lookup, independent of the previous commit's result.
    # `rejected` collects why present records were refused, for operator diagnostics.
    for version in shared.daily_versions(identity, MAX_AGE_SECONDS // 86400 + 2):
        for name in _package_files(version):
            if not name.startswith("record-"):
                continue
            proof = version + "/" + name
            try:
                return proof, load_record(proof, identity)
            except HTTPError as error:
                if error.code != 404:
                    raise
            except (ValueError, KeyError, TypeError) as error:
                if rejected is not None:
                    rejected.append(f"{proof}: {error}")
                continue
    return None


# Publication: upload SBOM first and the completed record last

def publish_record(identity, results, inherited_from=""):
    if inherited_from:
        if not shared.HEX40.fullmatch(inherited_from):
            raise ValueError("Invalid inherited develop commit")
        ran = {"plan", "branch-policy", "image"}
        if set(results) != ran | set(INHERITED_CHECKS) or any(
            results[name].get("result") != ("success" if name in ran else "skipped") for name in results
        ):
            raise ValueError("Only a complete develop-derived release run can publish inherited evidence")
    else:
        required = set(SOURCE_CHECKS) | {"branch-policy", "secrets", "plan", "image"}
        if set(results) != required or any(value.get("result") != "success" for value in results.values()):
            raise ValueError("Only a complete successful CI run can publish evidence")
    reports = Path("backend/target/ci-reports")
    sbom = (reports / "sbom.cdx.json").read_bytes()
    if json.loads(sbom).get("bomFormat") != "CycloneDX":
        raise ValueError("Missing CycloneDX SBOM")
    scan = json.loads((reports / "image-cve.json").read_bytes())
    if not scan.get("Results"):
        raise ValueError("Image scan contains no analyzed targets")
    if any(v.get("Severity") in ("HIGH", "CRITICAL") for item in scan["Results"] for v in item.get("Vulnerabilities", [])):
        raise ValueError("Image CVE report contains blocking findings")
    now = datetime.now(timezone.utc)
    record = {
        "schema": SCHEMA, "repository": os.environ["REPOSITORY"], "fingerprint": identity,
        "source_sha": os.environ["SOURCE_SHA"], "validated_at": now.isoformat(),
        "run_url": os.environ["RUN_URL"],
        "image": (reports / "image-ref.txt").read_text().strip(),
        # The image job hashed the JAR it baked in; the JAR itself never leaves that job.
        "jar_sha256": (reports / "jar-sha256.txt").read_text().strip(),
        "sbom_sha256": hashlib.sha256(sbom).hexdigest(),
        "checks": {name: "inherited" if inherited_from and name in INHERITED_CHECKS else "success"
                   for name in set(SOURCE_CHECKS) | {"branch-policy", "secrets", "image-cve", "sbom"}},
    }
    if inherited_from:
        record["inherited_from"] = inherited_from
    validate_record(record, identity, now)
    # Append-only files avoid races and permit same-day refresh without overwriting evidence.
    version = identity + "-" + now.strftime("%Y%m%d")
    name = "record-" + now.strftime("%Y%m%d%H%M%S%f") + "-" + os.environ["GITHUB_RUN_ID"] + ".json"
    _put_once(version, "sbom-" + record["sbom_sha256"] + ".json", sbom)
    _put_once(version, name, json.dumps(record, sort_keys=True).encode())
    return version + "/" + name, record


# Pushed-image metadata

def write_image_digest():
    reports = Path("backend/target/ci-reports")
    prefix = os.environ["IMAGE_REPOSITORY"] + "@sha256:"
    matches = [value for value in json.loads((reports / "repo-digests.json").read_text())
               if shared.immutable_image(value, prefix)]
    if len(set(matches)) != 1:
        raise ValueError("Expected one unambiguous pushed image digest")
    (reports / "image-ref.txt").write_text(matches[0] + "\n")


# Command entry point: each command has one workflow responsibility.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=(
        "publish-record", "verify-record", "write-image-digest",
    ))
    command = parser.parse_args().command
    if command == "write-image-digest":
        write_image_digest()
        return

    identity = os.environ["FINGERPRINT"]
    if command == "publish-record":
        proof, record = publish_record(identity, json.loads(os.environ["CHECK_RESULTS"]),
                                       os.environ.get("INHERITED_FROM", ""))
    else:  # verify-record
        proof = os.environ["PROOF_VERSION"]
        record = load_record(proof, identity)

    verify_image(record["image"])
    outputs.write(proof=proof, image=record["image"])
    reports = Path("backend/target/ci-reports")
    reports.mkdir(parents=True, exist_ok=True)
    (reports / "evidence.json").write_text(json.dumps(record, indent=2) + "\n")
    print(f"Verified backend image: {record['image']} (CI: {record['run_url']})")


if __name__ == "__main__":
    main()
