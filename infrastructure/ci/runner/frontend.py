#!/usr/bin/env python3
"""Dispatch trusted frontend checks to the leased worker; transport-only fallback."""
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tarfile
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "infrastructure/ci"))
from lib import outputs, remote as transport  # noqa: E402
# Coordinator deadline per attempt.
DEADLINES = {"checks": 5400, "e2e": 5400}
STAGES = {"frontend-e2e": {"install", "e2e"},
          "frontend-checks": {"install", "format", "quality", "types", "portfolio", "unit", "dependencies"}}


def output(handled):
    if os.environ.get("GITHUB_OUTPUT"):
        outputs.write(handled=handled)


def unpack(archive, identity, lease, phase):
    with tarfile.open(archive) as bundle:
        members = bundle.getmembers()
        if sum(m.size for m in members) > 3 * 1024**3:
            raise ValueError("Worker evidence exceeds limit")
        for item in members:
            name = Path(item.name)
            if name.is_absolute() or ".." in name.parts or not (item.isfile() or item.isdir()):
                raise ValueError("Unsafe worker evidence")
            if item.name not in {"remote-result.json", "frontend/test-results/ci", "frontend/test-results/builds"} and not item.name.startswith(("frontend/test-results/ci/", "frontend/test-results/builds/")):
                raise ValueError("Unexpected worker output")
        result = json.load(bundle.extractfile("remote-result.json"))
        if result.get("identity") != identity or result.get("lease") != lease or result.get("phase") != phase:
            raise ValueError("Worker evidence source mismatch")
        if type(result.get("code")) is not int or not 0 <= result["code"] <= 255:
            raise ValueError("Invalid worker exit status")
        if result.get("code") == 0:
            stages = json.load(bundle.extractfile("frontend/test-results/ci/remote-stages.json"))
            if set(stages) != STAGES[phase] or any(s.get("outcome") != "success" for s in stages.values()):
                raise ValueError("Incomplete successful worker evidence")
            if phase == "frontend-e2e":
                timing = json.load(bundle.extractfile("frontend/test-results/ci/e2e-timing.json"))
                if not timing or any(row.get("code") != 0 for row in timing.values()):
                    raise ValueError("Failed or empty E2E evidence")
            else:
                unit = json.load(bundle.extractfile("frontend/test-results/ci/unit.json"))
                if unit.get("numTotalTests", 0) <= 0 or unit.get("numFailedTests") != 0 or unit.get("numPendingTests") != 0:
                    raise ValueError("Failed or skipped unit evidence")
        for item in members:
            if item.name.startswith("frontend/"):
                bundle.extract(item, ROOT, filter="data")
        target = ROOT / "frontend/test-results/ci/remote-execution.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(result, indent=2))
        return result


def main(lane):
    if lane not in DEADLINES:
        raise ValueError("Unknown frontend lane")
    output(False)
    if lane == "e2e" and os.environ.get("MODE") != "check":
        return 0
    if not transport.enabled():
        print(f"Frontend {lane}: srv execution (remote policy disabled)", flush=True)
        return 0
    if any(not os.environ.get(k) for k in ["CI_REMOTE_KEY", "CI_REMOTE_KNOWN_HOSTS", "CI_REMOTE_HOST"]):
        print("Frontend worker not provisioned; srv fallback", flush=True)
        return 0
    state = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / f"stayflow-frontend-{lane}"
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name, key in [("key", "CI_REMOTE_KEY"), ("known_hosts", "CI_REMOTE_KNOWN_HOSTS")]:
        (state / name).write_text(os.environ[key] + "\n")
        (state / name).chmod(0o600)
    phase = f"frontend-{lane}"
    identity = transport.identity()
    host = os.environ["CI_REMOTE_HOST"]
    server = os.environ["CI_SERVER_URL"]
    allowed = ["APPS", "SUITE", "MODE", "FE_TEST_SELECTION", "SOURCE_SHA"]
    environment = {k: os.environ[k] for k in allowed if k in os.environ}
    device = {k: os.environ.get(k, "") for k in ["WAYDROID_HOST", "WAYDROID_SSH_KEY", "WAYDROID_KNOWN_HOSTS"]} if lane == "e2e" else {}
    branch = os.environ.get("CI_HEAD_REF") if os.environ.get("CI_EVENT") == "pull_request" else os.environ["CI_REF"].removeprefix("refs/heads/")
    ssh = transport.ssh_args(state)
    control = transport.control_args(state)
    try:
        for attempt in range(3):
            lease = secrets.token_hex(16)
            print(f"Frontend {lane}: test-server attempt {attempt + 1}/3, connection timeout 10s", flush=True)
            try:
                subprocess.run([*ssh, "-M", "-f", "-N", host], check=True, timeout=10,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                subprocess.run([*ssh, host, f"probe {phase} {server}"], check=True, timeout=10, stdout=subprocess.DEVNULL)
                request = {"identity": identity, "branch": branch, "server": server,
                           "environment": environment, "device": device}
                with (state / "worker.log").open("w") as log:
                    child = subprocess.Popen([*control, host, f"run {lease} {phase}"], stdin=subprocess.PIPE,
                                             stdout=log, stderr=log)
                    try:
                        child.stdin.write((json.dumps(request) + "\n").encode()); child.stdin.flush()
                        deadline = time.monotonic() + DEADLINES[lane]
                        while child.poll() is None:
                            if time.monotonic() > deadline:
                                raise TimeoutError("Worker execution deadline")
                            try:
                                child.stdin.write(b"heartbeat\n"); child.stdin.flush()
                            except BrokenPipeError:
                                break
                            time.sleep(2)
                        code = child.wait(timeout=20)
                    finally:
                        try:
                            child.stdin.close()
                        except BrokenPipeError:
                            pass
                        if child.poll() is None:
                            child.terminate(); child.wait(timeout=20)
                if code in (75, 255):
                    raise ConnectionError("Worker lease disconnected")
                archive = state / "result.tar.gz"
                with archive.open("wb") as dest:
                    subprocess.run([*ssh, host, f"fetch {lease} {phase}"], stdout=dest, check=True, timeout=180)
                result = unpack(archive, identity, lease, phase)
                output(True)
                print(f"Frontend {lane}: executed on {result['hostname']}; exit={result['code']}; {result['seconds']:.1f}s", flush=True)
                return int(result["code"])
            except (ConnectionError, TimeoutError, subprocess.TimeoutExpired, subprocess.CalledProcessError) as error:
                print(f"Worker transport unavailable ({type(error).__name__}); retrying connection, not masking test results", flush=True)
                if (state / "worker.log").exists():
                    reports = ROOT / "frontend/test-results/ci"
                    reports.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(state / "worker.log", reports / f"remote-transport-{attempt + 1}.log")
            finally:
                try:
                    subprocess.run([*ssh, host, f"clean {lease} {phase}"], timeout=10,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                except (subprocess.TimeoutExpired, OSError):
                    pass
                try:
                    transport.disconnect(state)
                except (subprocess.TimeoutExpired, OSError):
                    pass
        # Never leave partial reports to be confused with a complete local result.
        print(f"Frontend {lane}: transport failed after three attempts; srv runs the complete lane", flush=True)
        return 0
    finally:
        shutil.rmtree(state, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1]))
