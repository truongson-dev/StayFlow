"""Run the real backend workflow conditions with isolated, non-publishing fixtures."""
import argparse
import copy
import json
from pathlib import Path
import shutil
import subprocess

import yaml

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", required=True, type=Path)
parser.add_argument("--runner", required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[3]
output = args.output.resolve()
output.mkdir(parents=True, exist_ok=False)
source = output / "source"
shutil.copytree(root / "backend/ci", source / "backend/ci", ignore=shutil.ignore_patterns("__pycache__"))
for command in (["git", "init", "-q"], ["git", "remote", "add", "origin", "https://example.test/ci.git"],
                ["git", "add", "."], ["git", "-c", "user.name=CI", "-c", "user.email=ci@example.test",
                                     "commit", "-qm", "Isolated workflow fixture"]):
    subprocess.run(command, cwd=source, check=True)
(source / "fixture.py").write_text('''import os, sys
stage = sys.argv[1]
case = os.environ["SCENARIO"]
print("FIXTURE " + stage, flush=True)
if stage == "plan" and case != "plan-failure":
    mode = "promote" if case == "promote" else "publish" if case in ("publish", "reuse", "image-failure", "verification-failure", "inherited") else "check"
    inherited = case == "inherited"
    checks = case not in ("docs", "inherited", "reuse", "promote", "verification-failure")
    publish = mode == "publish" and case not in ("reuse", "verification-failure")
    with open(os.environ["GITHUB_OUTPUT"], "a") as target:
        target.write("mode=" + mode + "\\nchecks=" + str(checks).lower()
                     + "\\ninherited=" + str(inherited).lower() + "\\npublish=" + str(publish).lower() + "\\n")
sys.exit(1 if case == stage + "-failure" else 0)
''')
workflow = yaml.safe_load((root / ".github/workflows/ci-backend.yaml").read_text())
workflow.pop(True, None)
workflow["on"] = {"workflow_dispatch": {}}
workflow.pop("concurrency", None)
cases = ("docs", "inherited", "source", "publish", "reuse", "promote", "plan-failure", "build-failure",
         "compile-failure", "upload-failure", "tests-failure", "secrets-failure", "format-lint-failure", "dependencies-failure", "image-failure", "verification-failure")
results = []
for case in cases:
    current = copy.deepcopy(workflow)
    current["env"] = {"SCENARIO": case}
    for name, job in current["jobs"].items():
        job.pop("container", None)
        job["defaults"] = {"run": {"working-directory": str(source)}}
        if name == "build":
            steps = [{"run": "python3 fixture.py build"}]
            for original in job["steps"]:
                command = original.get("run", "")
                artifact = original.get("with", {}).get("name")
                stage = ("compile" if command in {"bash backend/ci/build.sh", "python3 backend/ci/remote.py compile"} else
                         "tests" if command in {"python3 backend/ci/verify.py --compiled", "python3 backend/ci/remote.py verify"} else
                         "upload" if artifact == "backend-e2e-compiled" else None)
                if stage:
                    step = {"run": "python3 fixture.py " + stage}
                    for key in ("if", "id"):
                        if key in original:
                            step[key] = original[key]
                    steps.append(step)
            assert len(steps) == 4, "Compile, artifact upload and verification stages must be exercised"
            job["steps"] = steps
            continue
        if name != "merge-gate":
            job["steps"] = [{"run": "python3 fixture.py " + name, "id": "plan" if name == "plan" else "fixture"}]
            continue
        steps = [{"run": "python3 fixture.py merge-gate"}]
        for original in job["steps"]:
            command = original.get("run", "")
            if command.startswith("python3 backend/ci/gate.py"):
                steps.append(original)
                continue
            stage = original.get("id", "setup")
            step = {"run": "python3 fixture.py " + stage}
            for key in ("if", "id"):
                if key in original:
                    step[key] = original[key]
            steps.append(step)
        job["steps"] = steps
    path = output / (case + ".yaml")
    path.write_text(yaml.safe_dump(current, sort_keys=False))
    log_path = output / (case + ".log")
    with log_path.open("w") as log:
        result = subprocess.run([args.runner, "exec", "--image=-self-hosted", "--env-file", "/dev/null",
                                 "--artifact-server-port", "0", "--directory", str(source),
                                 "--workflows", str(path), "--event", "workflow_dispatch"],
                                stdout=log, stderr=subprocess.STDOUT)
    log = log_path.read_text()
    assert (result.returncode == 0) == (not case.endswith("-failure")), (case, log[-2000:])
    assert "FIXTURE merge-gate" in log, case
    if case in ("docs", "source", "plan-failure", "build-failure", "secrets-failure", "image-failure"):
        assert "FIXTURE verification" not in log, (case, "unexpected release verification")
    if case == "inherited":
        for skipped in ("build", "format-lint", "dependencies", "sast", "secrets"):
            assert "FIXTURE " + skipped not in log, (case, "redundant job ran", skipped)
        assert "FIXTURE verification" in log, (case, "inherited image was not verified")
    # The image job follows the plan's publish decision, independently of the source checks.
    if case != "plan-failure":
        built = case in ("inherited", "publish", "image-failure")
        assert ("FIXTURE image" in log) == built, (case, "image job did not follow the publish plan")
    if case in ("build-failure", "dependencies-failure"):
        for sibling in ("build", "format-lint", "dependencies", "sast"):
            assert "FIXTURE " + sibling in log, (case, "cancelled independent check")
    if case in ("format-lint-failure", "secrets-failure"):
        for heavy in ("build", "dependencies"):
            assert "FIXTURE " + heavy in log, (case, "cancelled independent check")
    if case == "format-lint-failure":
        assert "FIXTURE sast" in log, (case, "cancelled independent SAST")
    if case == "compile-failure":
        assert "FIXTURE compile" in log and "FIXTURE tests" not in log and "FIXTURE upload" not in log, case
    if case == "upload-failure":
        assert "FIXTURE compile" in log and "FIXTURE upload" in log and "FIXTURE tests" in log, case
    if case == "tests-failure":
        assert "FIXTURE compile" in log and "FIXTURE upload" in log and "FIXTURE tests" in log, case
    results.append({"case": case, "exit_code": result.returncode})
    print(json.dumps(results[-1]), flush=True)
(output / "results.json").write_text(json.dumps(results, indent=2))
