"""Pin the image a staged rc ran and resolve the final rc's image for production.

    publish(env)   # Staging, after the rc environment is up (backend/ci/pin.py publish)
    resolve(env)   # Prod seal on the release head (infrastructure/deployment/production/seal.py precondition; backend/ci/pin.py resolve)

Production runs exactly the image QA tested: the rc tag whose tree equals HEAD's tree and
that is the last rc of its version. Prod seal copies it into the prod seal; CD on main reads
only the seal. Pins are append-only Generic Package files under version "staged-<tag>",
beside (never inside) the CI evidence versions.
"""
from datetime import datetime, timezone
import json
import os
import subprocess

from . import evidence as shared, gitea, http_client
from .versions import RC_TAG

SCHEMA = 1


# Transport: authenticated Generic Package files. Reads wait 30 s, keep at most 1 MiB and follow redirects.

def packages():
    return gitea.Packages(os.environ["EVIDENCE_URL"], gitea.registry_auth(), timeout=30, limit=http_client.MIB)


def _version(tag):
    return "staged-" + tag


def _pin_names(tag):
    return sorted((item["name"] for item in packages().files(_version(tag)) if item["name"].startswith("pin-")),
                  reverse=True)


def _read(tag, name):
    return packages().get(_version(tag), name)


# Pins

def validate_pin(pin, tag, sha):
    """A pin must name this rc, its exact commit and an immutable image of this repository."""
    if not isinstance(pin, dict) or pin.get("schema") != SCHEMA or pin.get("tag") != tag:
        raise ValueError("Pin schema or tag mismatch")
    if pin.get("repository") != os.environ["REPOSITORY"]:
        raise ValueError("Pin belongs to another repository")
    if pin.get("source_sha") != sha:
        raise ValueError("Pin was staged from another commit than the rc tag")
    prefix = os.environ["IMAGE_REPOSITORY"] + "@sha256:"
    image = pin.get("image", "")
    if not shared.immutable_image(image, prefix):
        raise ValueError("Invalid immutable image reference")
    return pin


def publish(env=os.environ):
    tag, sha = env["STAGING_TAG"], env["STAGING_SHA"]
    if not RC_TAG.fullmatch(tag) or not shared.HEX40.fullmatch(sha):
        raise ValueError("Pin needs an rc tag and a full commit")
    now = datetime.now(timezone.utc)
    pin = validate_pin({"schema": SCHEMA, "repository": env["REPOSITORY"], "tag": tag, "source_sha": sha,
                        "image": env["STAGING_IMAGE"], "ci_run_url": env["STAGING_CI_RUN_URL"],
                        "staging_run_url": env["STAGING_RUN_URL"], "pinned_at": now.isoformat()}, tag, sha)
    name = f"pin-{now.strftime('%Y%m%d%H%M%S%f')}-{env['GITHUB_RUN_ID']}.json"
    packages().put(_version(tag), name, json.dumps(pin, sort_keys=True).encode())
    return name, pin


# Resolution: which rc does main ship

def _git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def final_rc(tags, tree_of):
    """The last rc of the newest version whose tree equals HEAD's; refuse if a later rc differs."""
    parsed = {tag: tuple(map(int, match.groups())) for tag in tags if (match := RC_TAG.fullmatch(tag))}
    matching = {tag: number for tag, number in parsed.items() if tree_of(tag) == tree_of("HEAD")}
    if not matching:
        raise ValueError("Release content equals no rc tag: cut and stage an rc from the release head first")
    version = max(number[:3] for number in matching.values())
    last = max((tag for tag, number in parsed.items() if number[:3] == version), key=parsed.__getitem__)
    if last not in matching:
        raise ValueError(f"Release content differs from the last rc {last}: stage the rc that production ships")
    return last


def resolve(env=os.environ):
    tags = _git("tag", "--list", "v*-rc.*").split()
    tag = final_rc(tags, lambda ref: _git("rev-parse", ref + "^{tree}"))
    sha = _git("rev-parse", tag + "^{commit}")
    for name in _pin_names(tag):
        try:
            pin = validate_pin(json.loads(_read(tag, name)), tag, sha)
            break
        except ValueError:
            continue
    else:
        raise ValueError(f"{tag} has no valid staged pin: run Staging for {tag} first")
    verify_image(pin["image"], env)
    return tag, pin


def verify_image(image, env=os.environ):
    shared.verify_images([image], env["REGISTRY"], env["REGISTRY_USER"], env["REGISTRY_TOKEN"])
