"""Exact required job inventories. Failures, missing outcomes and unexpected skips block."""
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "infrastructure/ci"))
from lib import outputs, policy as shared  # noqa: E402
from lib.release_sync import require_sync  # noqa: E402

from policy import APPS, BUILD_JOBS, CHECKS


def validate(results, *, checks, mode="check", apps=APPS, mac_tests=True, inherited=False):
    if mode not in ("check", "publish", "promote", "sync") or type(checks) is not bool:
        raise ValueError("Invalid or missing plan")
    if mode == "sync":
        if checks or inherited or apps:
            raise ValueError("Unchanged release pushes cannot select checks or apps")
        require_sync(os.environ)
    if type(inherited) is not bool or inherited and checks:
        raise ValueError("Invalid develop inheritance plan")
    if mode == "promote" and checks:
        raise ValueError("Promotion requires existing release evidence")
    expected = {"plan", "secrets", *CHECKS}
    if set(results) != expected:
        raise ValueError("Required job inventory mismatch")
    optional = set(CHECKS) if not checks else set()
    if inherited or mode == "sync":
        optional.add("secrets")
    if type(mac_tests) is not bool:
        raise ValueError("Invalid Mac test policy")
    if not mac_tests:
        print("Native iOS tests disabled by ENABLE_MAC_TESTS=false")
    if "mobile" not in apps or not mac_tests:
        optional.add("ios")
    for job in sorted(expected):
        result = results[job].get("result")
        wanted = "skipped" if job in optional else "success"
        print(f"{job}: {result!r}; required {wanted}")
        if (result not in ("skipped", "") if wanted == "skipped" else result != "success"):
            raise ValueError(f"Required job did not match plan: {job}")
    return results


def validate_builds(results, plan):
    """Release builds, the store builds included, are required on every release event and skipped elsewhere."""
    if not isinstance(plan, dict) or type(plan.get("release_build")) is not bool or not isinstance(plan.get("build_web"), list) \
            or any(type(plan.get(key)) is not bool for key in ("build_ipa", "build_aab")):
        raise ValueError("Invalid or missing build plan")
    if set(results) != set(BUILD_JOBS):
        raise ValueError("Build job inventory mismatch")
    release = plan["release_build"]
    if not release and (plan["build_web"] or plan["build_ipa"] or plan["build_aab"]):
        raise ValueError("Builds planned outside a release event")
    planned = {"build-web": bool(plan["build_web"]), "build-ipa": plan["build_ipa"],
               "build-aab": plan["build_aab"], "release-manifest": True}
    for job in BUILD_JOBS:
        result = results[job].get("result") if isinstance(results[job], dict) else None
        wanted = "success" if release and planned[job] else "skipped"
        print(f"{job}: {result!r}; required {wanted}")
        if (result not in ("skipped", "") if wanted == "skipped" else result != "success"):
            raise ValueError(f"Required build job did not match plan: {job}")
    return results


def verify_release_steps(steps, mode):
    shared.require_steps(steps, (("gate", True), ("verification", mode in ("publish", "promote"))))


SOURCE_CHECKS = ("format", "quality", "types", "unit", "dependencies")


def validate_batch(results):
    """Use step outcomes, never continue-on-error conclusions; omissions and skips fail closed."""
    if not isinstance(results, dict) or set(results) != set(SOURCE_CHECKS):
        raise ValueError("Source check inventory mismatch")
    failed = []
    for name in SOURCE_CHECKS:
        outcome = results[name].get("outcome") if isinstance(results[name], dict) else None
        print(f"{name}: {outcome!r}; required success")
        if outcome != "success":
            failed.append(name)
    if failed:
        raise ValueError("Source checks did not pass: " + ", ".join(failed))
    return results


if __name__ == "__main__":
    if sys.argv[1:] == ["batch"]:
        result = json.loads(os.environ["CHECK_RESULTS"])
        report = Path(__file__).resolve().parents[2] / "test-results/ci/check-outcomes.json"
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(result, indent=2) + "\n")
        validate_batch(result)
        sys.exit(0)
    if sys.argv[1:] not in (["checks"], ["finish"]):
        raise ValueError("Expected batch, checks or finish")
    needs = json.loads(os.environ["RESULTS"])
    if not set(BUILD_JOBS) <= set(needs):
        raise ValueError("Build job inventory mismatch")
    builds = {job: needs.pop(job) for job in BUILD_JOBS}
    result = validate(needs,
                      checks=json.loads(os.environ["CHECKS"]), mode=os.environ["MODE"],
                      apps=json.loads(os.environ["APPS"]),
                      mac_tests=os.environ.get("ENABLE_MAC_TESTS", "").lower() != "false",
                      inherited=json.loads(os.environ.get("INHERITED", "false")))
    if sys.argv[1:] == ["checks"]:
        outputs.write(results=result, publish=os.environ["MODE"] == "publish" and os.environ["CHECKS"] == "true",
                release=os.environ["MODE"] in ("publish", "promote"))
    else:
        verify_release_steps(json.loads(os.environ["STEPS"]), os.environ["MODE"])
        # Builds never block test evidence; the final gate requires both.
        build_plan = json.loads(os.environ.get("BUILDS") or "null")
        if os.environ["MODE"] == "sync" and build_plan != {
            "release_build": False, "build_web": [], "build_ipa": False, "build_aab": False
        }:
            raise ValueError("Unchanged release pushes cannot build or publish a manifest")
        validate_builds(builds, build_plan)
