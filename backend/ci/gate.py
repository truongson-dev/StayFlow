"""Backend-only gates: validate the plan and exact expected job outcomes."""
import argparse
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import outputs, policy as shared  # noqa: E402
from lib.release_sync import require_sync  # noqa: E402

from policy import SOURCE_CHECKS


def verify(results, required, skipped=()):
    if not isinstance(results, dict) or set(results) != set(required) | set(skipped):
        raise ValueError("Required job inventory is missing or malformed")
    for name, value in results.items():
        result = value.get("result") if isinstance(value, dict) else None
        # act reports intentionally unstarted jobs as empty; missing remains invalid.
        accepted = ("skipped", "") if name in skipped else ("success",)
        print(f"{name}: {result!r}; required={accepted}")
        if result not in accepted:
            raise ValueError(f"Required job did not satisfy the plan: {name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("validate-checks", "finish"))
    command = parser.parse_args().command
    mode, checks = os.environ["MODE"], os.environ["CHECKS"]
    inherited = os.environ.get("INHERITED", "false")
    publish = os.environ.get("PUBLISH", "")
    if mode not in ("check", "publish", "promote", "sync") or checks not in ("true", "false"):
        raise ValueError("Missing or invalid backend plan")
    if inherited not in ("true", "false") or inherited == "true" and checks != "false":
        raise ValueError("Missing or invalid develop inheritance plan")
    if publish not in ("true", "false") or publish == "true" and mode != "publish":
        raise ValueError("Missing or invalid image publication plan")
    if inherited == "true" and mode != "publish":
        raise ValueError("Develop-derived release events must follow the release publication plan")
    if mode == "promote" and checks != "false":
        raise ValueError("Release promotion requires existing evidence")
    if mode == "sync":
        if (checks, inherited, publish) != ("false", "false", "false"):
            raise ValueError("Unchanged release pushes cannot check or publish")
        require_sync(os.environ)
    results = json.loads(os.environ["RESULTS"])
    # Tests follow the source and the image follows the record: each is required or skipped on its own.
    skip_secrets = inherited == "true" or mode == "sync"
    required = ("plan", "branch-policy") + (() if skip_secrets else ("secrets",))
    required += SOURCE_CHECKS if checks == "true" else ()
    required += ("image",) if publish == "true" else ()
    skipped = () if checks == "true" else SOURCE_CHECKS
    skipped += ("secrets",) if skip_secrets else ()
    skipped += () if publish == "true" else ("image",)
    verify(results, required, skipped)
    if command == "validate-checks":
        # Export only this gate's validated results; no registry dependency is needed.
        outputs.write(results=json.dumps(results, separators=(",", ":")), publish=publish,
                      release=mode in ("publish", "promote"))
    else:
        verify_release_steps(json.loads(os.environ["STEPS"]), mode, publish == "true")


def verify_release_steps(steps, mode, publish):
    """Require successful real steps, never an inferred success from a skipped job."""
    shared.require_steps(steps, (("gate", True), ("evidence", mode == "publish" and publish),
                                 ("verification", mode in ("publish", "promote"))))


if __name__ == "__main__":
    main()
