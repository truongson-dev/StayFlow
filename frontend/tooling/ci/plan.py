"""Select affected apps, required browser suites and release proof reuse."""
import os
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import outputs  # noqa: E402
from lib.release_sync import validated_parent  # noqa: E402

from policy import APPS, fingerprint, git, inherits_develop_validation, mode
from impact import full_selection, select_impact


def select(env):
    previous = validated_parent(env)
    if previous:
        return {"mode": "sync", "apps": [], "checks": False, "inherited": False,
                "selection": full_selection(reason="unchanged-release-tree", source_sha=env["SOURCE_SHA"], base_sha=previous),
                "suite": "full"}
    inherited = inherits_develop_validation(env)
    selected_mode = "check" if inherited else mode(env)
    selection = full_selection(
        reason="develop-validation-inherited" if inherited else "full-validation",
        source_sha=env.get("SOURCE_SHA", ""),
        base_sha=env.get("BASE_SHA", ""),
    )
    # A PR into release still supplies complete release proof, never impact-only coverage.
    if selected_mode == "check" and env.get("EVENT") == "pull_request" and not env.get("BASE", "").startswith("release/"):
        try:
            base = git("merge-base", env["BASE_SHA"], env["SOURCE_SHA"]).decode().strip()
            paths = git("diff", "--no-renames", "--name-only", "-z", base, env["SOURCE_SHA"]).decode().split("\0")
            deleted = git("diff", "--no-renames", "--name-only", "--diff-filter=D", "-z", base, env["SOURCE_SHA"]).decode().split("\0")
            added = git("diff", "--no-renames", "--name-only", "--diff-filter=A", "-z", base, env["SOURCE_SHA"]).decode().split("\0")
            selection = select_impact(paths, source_sha=env["SOURCE_SHA"], base_sha=base, deleted=deleted, added=added)
        except (KeyError, subprocess.CalledProcessError):
            selection["reasons"] = ["missing-history-full-validation"]
    apps = selection["apps"]
    return {"mode": selected_mode, "apps": apps, "checks": bool(apps) and not inherited,
            "inherited": inherited, "selection": selection,
            "suite": "full" if selection["mode"] == "full" else "smoke"}



if __name__ == "__main__":
    plan = select(os.environ)
    plan["fingerprint"] = "" if plan["mode"] == "sync" else fingerprint(os.environ["SOURCE_SHA"])
    # Release promotion never trusts the branch name or a previous green status alone.
    if plan["mode"] in ("publish", "promote"):
        from evidence import find_record
        try:
            found = find_record(plan["fingerprint"])
        except (OSError, ValueError, KeyError, TypeError):
            if plan["mode"] == "promote":
                raise ValueError("Cannot verify frontend release evidence; promotion blocked") from None
            print("Frontend proof unavailable; run full release validation")
            found = ""
        if found and os.environ.get("EVENT") != "workflow_dispatch":
            plan.update(checks=False, proof=found)
        elif plan["mode"] == "promote":
            raise ValueError("No fresh complete frontend release proof; rerun release CI first")
    plan.setdefault("proof", "")
    outputs.write(**plan)
