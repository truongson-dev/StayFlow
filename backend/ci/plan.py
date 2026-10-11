"""Choose checks, image publication or verified reuse for this backend CI event.

Tests follow the source: develop's exact content inherits develop's checks, anything else runs them.
The image follows the fingerprint: a fresh verified record is reused, otherwise one image is built.
"""
import os
from pathlib import Path
import subprocess
import sys
from urllib.error import URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import outputs  # noqa: E402
from lib.release_sync import validated_parent  # noqa: E402

from policy import develop_source, event_mode, fingerprint, source_changed
import evidence


def main():
    env = os.environ
    previous = validated_parent(env)
    if previous:
        outputs.write(mode="sync", checks="false", inherited="false", inherited_from="",
                      publish="false", fingerprint="", image="", proof="")
        print(f"Backend plan: unchanged release tree, validation reused from {previous}")
        return
    inherited_from = develop_source(env)
    inherited = bool(inherited_from)
    # Develop-derived release events pass the same gates as a release push, minus repeated source checks.
    mode = "publish" if inherited else event_mode(env)
    identity = fingerprint()
    checks, image, proof, found = True, "", "", None
    if mode in ("publish", "promote"):
        try:
            found = None if env.get("EVENT") == "workflow_dispatch" else evidence.find_record(identity)
            if found:
                evidence.verify_image(found[1]["image"])
        except (URLError, ValueError, KeyError, TypeError, TimeoutError, subprocess.CalledProcessError):
            found = None
            print("Evidence unavailable; reuse is not authorized")
    if found:
        # The record already proves this exact backend input passed (or inherited) every check.
        proof, record = found
        image = record["image"]
        checks = False
    elif inherited:
        checks = False
    elif mode == "promote":
        raise ValueError("Release has no fresh verified backend image; rerun CI on release before promotion")
    elif mode == "check":
        checks = source_changed(env)
    # A new image is built whenever release content has no fresh verified image.
    publish = mode == "publish" and not found
    outputs.write(
        mode=mode,
        checks=str(checks).lower(),
        inherited=str(inherited).lower(),
        inherited_from=inherited_from,
        publish=str(publish).lower(),
        fingerprint=identity,
        image=image,
        proof=proof,
    )
    print(
        f"Backend plan: mode={mode}, checks={checks}, develop_validation_inherited={inherited}, "
        f"publish={publish}, verified_reuse={bool(proof)}"
    )


if __name__ == "__main__":
    main()
