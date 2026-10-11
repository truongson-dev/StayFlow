#!/usr/bin/env python3
"""Optional SSH backend worker. Transport failures fall back; test failures never do."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tarfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import remote as transport  # noqa: E402
from lib.remote import enabled, identity  # noqa: E402

from compiled import validate
from portfolio import inventory
from test import check_reports

ROOT = Path(__file__).resolve().parents[2]
STATE = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "stayflow-remote"
REPORTS = ROOT / "backend/target/ci-reports"


def connect():
    host = os.environ["CI_REMOTE_HOST"]
    check = subprocess.run([*transport.ssh_args(STATE), "-O", "check", host], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if check.returncode:
        subprocess.run([*transport.ssh_args(STATE), "-M", "-f", "-N", host], check=True, timeout=10)
    subprocess.run([*transport.ssh_args(STATE), host, f"probe - {os.environ['CI_SERVER_URL']}"], check=True, timeout=10,
                   stdout=subprocess.DEVNULL)


def disconnect():
    transport.disconnect(STATE)


def run_remote(lease, phase):
    branch = os.environ.get("CI_HEAD_REF") if os.environ.get("CI_EVENT") == "pull_request" else os.environ["CI_REF"].removeprefix("refs/heads/")
    request = {"identity": identity(), "branch": branch, "server": os.environ["CI_SERVER_URL"]}
    with (STATE / f"{phase}.log").open("w") as log:
        control = transport.control_args(STATE)
        child = subprocess.Popen([*control, os.environ["CI_REMOTE_HOST"], f"run {lease} {phase}"],
                                 stdin=subprocess.PIPE, stdout=log, stderr=subprocess.STDOUT)
        try:
            child.stdin.write((json.dumps(request) + "\n").encode()); child.stdin.flush()
            while child.poll() is None:
                try:
                    child.stdin.write(b"heartbeat\n"); child.stdin.flush()
                except BrokenPipeError:
                    break
                time.sleep(2)
            return child.wait(timeout=1900)
        finally:
            try:
                child.stdin.close()
            except BrokenPipeError:
                pass  # The lost SSH connection is handled by its exit status.
            if child.poll() is None:
                child.terminate(); child.wait(timeout=15)


def fetch(lease, phase):
    archive = STATE / f"{phase}.tar.gz"
    with archive.open("wb") as output:
        subprocess.run([*transport.ssh_args(STATE), os.environ["CI_REMOTE_HOST"], f"fetch {lease} {phase}"],
                       stdout=output, check=True, timeout=180)
    with tarfile.open(archive) as bundle:
        members = bundle.getmembers()
        if sum(member.size for member in members) > 1024 ** 3:
            raise ValueError("Oversized worker report")
        for member in members:
            name = Path(member.name)
            if name.is_absolute() or '..' in name.parts or not (member.isfile() or member.isdir()):
                raise ValueError("Unsafe worker report")
            if not (member.name == "remote-result.json" or member.name.startswith(("backend/target/", "remote-logs/"))):
                raise ValueError("Unexpected worker report path")
        result = json.load(bundle.extractfile("remote-result.json"))
        if result.get("identity") != identity() or result.get("lease") != lease or result.get("phase") != phase:
            raise ValueError("Worker evidence does not match this attempt/source")
        for member in members:
            if member.name.startswith("backend/target/"):
                bundle.extract(member, ROOT, filter="data")
            elif member.isfile():
                dest = STATE / member.name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(bundle.extractfile(member).read())
    return result


def attempt(phase):
    statefile = STATE / "state.json"
    state = json.loads(statefile.read_text()) if statefile.exists() else {}
    for index in range(3):
        lease = secrets.token_hex(16) if phase == "compile" else state["lease"]
        state.update(lease=lease, remote=False, leases=sorted(set(state.get("leases", []) + [lease])))
        statefile.write_text(json.dumps(state))
        print(f"Remote {phase}: connection attempt {index + 1}/3 (10s timeout)", flush=True)
        try:
            connect()
            state['launched'] = sorted(set(state.get('launched', []) + [lease]))
            statefile.write_text(json.dumps(state))
            code = run_remote(lease, phase)
            if code in (75, 255):
                raise ConnectionError("Worker lease or SSH transport lost")
            try:
                result = fetch(lease, phase)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
                if code != 0:
                    raise ValueError("Worker failed and its diagnostic archive could not be retrieved") from error
                raise
            # A completed failed test/build is authoritative and cannot become a fallback pass.
            if code != result["code"]:
                raise ValueError("Worker exit/report mismatch")
            state.update(remote=True, code=code)
            statefile.write_text(json.dumps(state))
            print(f"Remote {phase}: exit={code}, {result['seconds']:.2f}s on {result['hostname']}", flush=True)
            return code
        except (ConnectionError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            print(f"Remote transport unavailable: {type(error).__name__}", flush=True)
            disconnect()
            # Lease expires within 10 seconds. Next execution also takes a nonblocking lock.
    print(f"Remote {phase}: three attempts exhausted; executing on srv", flush=True)
    state['remote'] = False
    statefile.write_text(json.dumps(state))
    return None


def compile_application():
    if not enabled():
        return subprocess.call(["bash", "backend/ci/build.sh"], cwd=ROOT)
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name, variable in [("key", "CI_REMOTE_KEY"), ("known_hosts", "CI_REMOTE_KNOWN_HOSTS")]:
        (STATE / name).write_text(os.environ[variable] + "\n")
        (STATE / name).chmod(0o600)
    result = attempt("compile")
    if result is None:
        return subprocess.call(["bash", "backend/ci/build.sh"], cwd=ROOT)
    if result == 0:
        validate()
    return result


def verify_application():
    statefile = STATE / "state.json"
    state = json.loads(statefile.read_text()) if statefile.exists() else {}
    if not enabled() or not state.get("remote"):
        return subprocess.call(["python3", "backend/ci/verify.py", "--compiled"], cwd=ROOT)
    validate()
    scan = ROOT / "backend/target/scan"
    scan.mkdir(exist_ok=True)
    for jar in (ROOT / "backend/target").glob("*.jar"):
        shutil.copy2(jar, scan / jar.name)
    # Test worker uses test-server CPU; JAR scan stays on srv alongside other scans.
    with ThreadPoolExecutor(max_workers=2) as executor:
        remote = executor.submit(attempt, "verify")
        cve = executor.submit(subprocess.call, ["bash", "backend/ci/scan.sh", "cve"], cwd=ROOT)
        code, scan_code = remote.result(), cve.result()
    if code is None:
        shutil.rmtree(REPORTS / "tests", ignore_errors=True)
        return subprocess.call(["python3", "backend/ci/verify.py", "--compiled"], cwd=ROOT)
    if code == 0:
        catalog = inventory(ROOT / "backend")
        check_reports(REPORTS / "tests/small", catalog["small"])
        check_reports(REPORTS / "tests/migration", catalog["migration"])
        import xml.etree.ElementTree as ET
        executed = []
        for directory in (REPORTS / "tests").glob("integration-*"):
            names = [ET.parse(path).getroot().get("name") for path in directory.glob("TEST-*.xml")]
            check_reports(directory, names)
            executed.extend(names)
        if sorted(executed) != sorted(catalog["integration"]):
            raise ValueError("Remote integration coverage missing or duplicated")
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "remote-coordination.json").write_text(json.dumps({"tests": code, "cve": scan_code, "source": identity()}))
    shutil.copytree(STATE / "remote-logs", REPORTS / "remote-logs", dirs_exist_ok=True)
    shutil.copy2(STATE / "remote-result.json", REPORTS / "remote-result.json")
    with tarfile.open(ROOT / "backend/target/backend-verification.tar.gz", "w:gz") as bundle:
        bundle.add(REPORTS, arcname="ci-reports")
    return code or scan_code


def cleanup():
    if not STATE.exists():
        return 0
    try:
        statefile = STATE / "state.json"
        if statefile.exists():
            state = json.loads(statefile.read_text())
            # Failed connection probes never created a remote workspace. In particular,
            # do not turn a successful local fallback red by SSHing to the dead host again.
            for lease in state.get("launched", []):
                try:
                    result = subprocess.run([*transport.ssh_args(STATE), os.environ["CI_REMOTE_HOST"], f"clean {lease} compile"], timeout=10)
                    if result.returncode:
                        print(f"Remote cleanup deferred for expired lease {lease}", flush=True)
                except subprocess.TimeoutExpired:
                    print(f"Remote cleanup deferred for unreachable lease {lease}", flush=True)
        disconnect()
    finally:
        shutil.rmtree(STATE)
    return 0


if __name__ == "__main__":
    raise SystemExit({"compile": compile_application, "verify": verify_application, "cleanup": cleanup}[sys.argv[1]]())
