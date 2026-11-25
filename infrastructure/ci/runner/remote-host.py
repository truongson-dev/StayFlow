#!/usr/bin/env python3
"""Forced SSH command for one dedicated backend worker; provision outside Git checkout.

Only accepts fixed verbs and random lease IDs. No arbitrary remote shell, paths,
environment secrets or shared source checkout. A silent/dead coordinator loses its
lease after ten seconds; child processes then receive TERM and bounded cleanup.
"""
import fcntl
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import select
import signal
import subprocess
import sys
import tarfile
import time
import urllib.request

ROOT = Path.home() / ".local/share/stayflow-ci-worker"
ROOT.mkdir(parents=True, exist_ok=True)
FRONTEND = ("frontend-e2e", "frontend-checks")
# srv names its Gitea in every request (its job's server URL). The worker talks to it directly, but only when the
# address is inside the Tailnet: a plain http(s) origin, no credentials, path, query or fragment.
SERVER = re.compile(r"(https?)://([A-Za-z0-9.-]+)(?::([0-9]{1,5}))?/?")
TAILNET = ipaddress.ip_network("100.64.0.0/10")
TAILNET_NAME = re.compile(r"([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+ts\.net")
REPOSITORY = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*/[A-Za-z0-9][A-Za-z0-9_.-]*")
# Everything a lease starts on the host's Docker engine (the frontend container, the backend PostgreSQL fixtures)
# carries this label instead of io.stayflow.ci.owner, which would let the frontend orphan sweep remove it mid-run.
LEASE_LABEL = "io.stayflow.ci.remote"


def gitea_base(server):
    """Return the validated Gitea origin (scheme, host, optional port) or refuse anything outside the Tailnet."""
    match = SERVER.fullmatch(server) if isinstance(server, str) else None
    if not match:
        raise ValueError("Invalid Gitea server URL")
    scheme, host, port = match.groups()
    if re.fullmatch(r"[0-9.]+", host):
        try:
            inside = str(ipaddress.IPv4Address(host)) == host and ipaddress.IPv4Address(host) in TAILNET
        except ValueError:
            inside = False
    else:
        inside = TAILNET_NAME.fullmatch(host.lower()) is not None
    if not inside or (port and not 1 <= int(port) <= 65535):
        raise ValueError("Gitea server is not a Tailnet address")
    return f"{scheme}://{host}" + (f":{port}" if port else "")


def source_url(request):
    """Read-only clone URL of the repository the request identifies on the validated Gitea. No Git credentials."""
    repository = request["identity"].get("CI_REPOSITORY", "")
    if not REPOSITORY.fullmatch(repository):
        raise ValueError("Invalid source repository")
    return f"{gitea_base(request.get('server'))}/{repository}.git"


def reach_gitea(base):
    """The worker must reach srv Gitea itself; a refused probe lets srv take its bounded fallback."""
    try:
        with urllib.request.urlopen(f"{base}/api/v1/version", timeout=5) as response:
            reached = response.status == 200
    except (OSError, http.client.HTTPException):
        reached = False
    if not reached:
        raise ValueError("test-server cannot reach srv Gitea directly")


def remove_leased_objects(lease):
    """Remove every container and volume labelled with the lease. Fails when Docker cannot answer, so the lease
    stays for the next sweep rather than leaking objects nothing can find any more."""
    def docker(*args):
        return subprocess.run(["docker", *args], capture_output=True, text=True, check=True, timeout=300).stdout.split()
    label = f"label={LEASE_LABEL}={lease}"
    containers = docker("ps", "-aq", "--no-trunc", "--filter", label)
    if containers:
        docker("rm", "--force", "--volumes", *containers)
    for volume in docker("volume", "ls", "-q", "--filter", label):
        docker("volume", "rm", volume)


def remove_lease(work):
    """A job killed mid-run leaves its root container, the only holder of root rights over the files it wrote."""
    import shutil
    name = f"stayflow-remote-{work.name}"
    for args in (["start", name], ["exec", name, "chown", "-R", f"{os.getuid()}:{os.getgid()}", str(work / "repo")]):
        subprocess.run(["docker", *args], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
    remove_leased_objects(work.name)
    shutil.rmtree(work)


def sweep_expired():
    """Remove only old unlocked worker leases, never caches or another checkout."""
    for work in ROOT.iterdir():
        if work.is_symlink() or not work.is_dir() or not re.fullmatch(r"[a-f0-9]{32}", work.name):
            continue
        if time.time() - work.stat().st_mtime < 3600:
            continue
        with (work / "lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue
            try:
                remove_lease(work)
            except (OSError, subprocess.SubprocessError) as error:
                print(f"Lease {work.name} not removed: {type(error).__name__}", file=sys.stderr)


def sweep_in_background():
    """A probe answers within seconds and must never fail on a lease it cannot remove."""
    subprocess.Popen([sys.executable, __file__, "--sweep"], start_new_session=True, stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def supervise(command, cwd, env, log):
    start = time.monotonic()
    heartbeat = start
    with log.open("w") as output:
        child = subprocess.Popen(command, cwd=cwd, env=env, stdout=output,
                                 stderr=subprocess.STDOUT, start_new_session=True)
        try:
            while child.poll() is None:
                ready, _, _ = select.select([sys.stdin.buffer], [], [], 1)
                if ready:
                    if not os.read(sys.stdin.fileno(), 4096):
                        return 75
                    heartbeat = time.monotonic()
                if time.monotonic() - heartbeat > 10 or time.monotonic() - start > 1800:
                    return 75
            return child.returncode
        finally:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(timeout=180)
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
                    child.wait()


def main():
    if sys.argv[1:] == ["--sweep"]:
        sweep_expired()
        return 0
    args = os.environ.get("SSH_ORIGINAL_COMMAND", "").split()
    if args[:1] == ["probe"]:
        # probe <phase> <gitea-url>; "-" names the backend worker, which has no phase.
        if len(args) != 3 or args[1] not in {"-", *FRONTEND}:
            raise ValueError("Unknown worker command")
        base = gitea_base(args[2])
        sweep_in_background()
        reach_gitea(base)
        if args[1] == "-":
            subprocess.run(["git", "--version"], check=True)
            subprocess.run(["java", "-version"], check=True)
            subprocess.run(["docker", "info", "--format", "{{.ServerVersion}}"], check=True)
            return 0
        if not (ROOT / "frontend-tools.json").is_file():
            raise ValueError("Frontend toolchain is not provisioned")
        tools = Path(json.loads((ROOT / "frontend-tools.json").read_text())["tools"])
        for relative in ["bin/pnpm", "bin/docker", "jdk-21/bin/java", "jdk-21/bin/jar", "jdk-21/bin/javac"]:
            if not os.access(tools / relative, os.X_OK):
                raise ValueError("Incomplete frontend worker toolchain")
        return 0
    if len(args) != 3 or args[0] not in {"run", "fetch", "clean"}:
        raise ValueError("Unknown worker command")
    verb, lease, phase = args
    if not re.fullmatch(r"[a-f0-9]{32}", lease) or phase not in {"compile", "verify", *FRONTEND}:
        raise ValueError("Invalid lease/phase")
    work = ROOT / lease
    work.mkdir(exist_ok=True)
    with (work / "lock").open("w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 75
        if verb == "fetch":
            with (work / f"{phase}.tar.gz").open("rb") as source:
                import shutil
                shutil.copyfileobj(source, sys.stdout.buffer)
            return 0
        if verb == "clean":
            import shutil
            # A killed verify leaves fixtures only this lease can name; remove them before the directory goes.
            remove_leased_objects(lease)
            shutil.rmtree(work)
            return 0
        # Read exactly one JSON line without buffering away following heartbeats.
        raw = bytearray()
        while not raw.endswith(b"\n"):
            byte = os.read(sys.stdin.fileno(), 1)
            if not byte or len(raw) > 262144:
                raise ValueError("Invalid worker request")
            raw.extend(byte)
        request = json.loads(raw)
        identity = request["identity"]
        allowed = {"CI_REPOSITORY", "CI_SOURCE_SHA", "CI_RUN_ID", "CI_RUN_ATTEMPT", "CI_EVENT", "CI_REF", "CI_BASE_REF", "BASE_SHA"}
        if set(identity) - allowed or not re.fullmatch(r"[a-f0-9]{40}", identity.get("CI_SOURCE_SHA", "")):
            raise ValueError("Invalid producer identity")
        if phase.startswith("frontend-"):
            import runpy
            clone_url = source_url(request)
            worker = runpy.run_path(str(ROOT / "frontend-worker.py"))
            return worker["execute"](work, phase, request, clone_url)
        env = os.environ.copy()
        env.update(identity)
        # Test server: one compile JVM takes 16 cores; verify runs up to 8 suite JVMs side by side.
        maven = "-Xmx6g -XX:ActiveProcessorCount=16" if phase == "compile" else "-Xmx4g -XX:ActiveProcessorCount=8"
        # CI_WORKER_LEASE labels the disposable PostgreSQL fixtures, so remove_lease finds them if verify is killed.
        env.update(CI="true", RUNNER_TEMP=str(work), CI_WORKER_LEASE=lease, MAVEN_OPTS=maven,
                   MAVEN_USER_HOME=str(ROOT / "maven"), MAVEN_ARGS=f"-Dmaven.repo.local={ROOT}/m2",
                   BE_INTEGRATION_SHARDS="6", BE_TEST_PARALLELISM="8")
        repo = work / "repo"
        start = time.monotonic()
        if phase == "compile":
            if repo.exists():
                raise ValueError("Compile lease already used")
            repo.mkdir()
            script = ['git', 'clone', '--no-checkout', '--depth=1', '--single-branch',
                      '--branch', request['branch'], source_url(request), str(repo)]
            if not re.fullmatch(r"[A-Za-z0-9_./-]+", request['branch']) or request['branch'].startswith('-'):
                raise ValueError("Invalid source branch")
            code = supervise(script, work, env, work / "checkout.log")
            if code == 0:
                subprocess.run(["git", "sparse-checkout", "set", "backend"], cwd=repo, check=True, stdout=subprocess.DEVNULL)
                code = subprocess.run(["git", "checkout", "--detach", identity["CI_SOURCE_SHA"]], cwd=repo,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode
            if code == 0:
                code = supervise(["bash", "backend/ci/build.sh"], repo, env, work / "compile.log")
        else:
            actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
            if actual != identity["CI_SOURCE_SHA"]:
                raise ValueError("Wrong worker source")
            import shutil
            shutil.rmtree(repo / "backend/target/ci-reports", ignore_errors=True)
            code = supervise(["python3", "backend/ci/verify.py", "--compiled", "--tests-only", "--host-fixtures"],
                             repo, env, work / "verify.log")
        result = {"phase": phase, "code": code, "seconds": time.monotonic() - start,
                  "identity": identity, "hostname": os.uname().nodename, "lease": lease}
        (work / f"{phase}.json").write_text(json.dumps(result))
        with tarfile.open(work / f"{phase}.tar.gz", "w:gz") as archive:
            archive.add(work / f"{phase}.json", arcname="remote-result.json")
            for log in work.glob("*.log"):
                archive.add(log, arcname=f"remote-logs/{log.name}")
            target = repo / "backend/target"
            if target.exists():
                for item in target.iterdir():
                    if phase == "compile" and (item.name in {"classes", "test-classes", "compiled.json", "backend-tests.tar.gz", "e2e-compiled"} or item.name.endswith('.jar')):
                        archive.add(item, arcname=f"backend/target/{item.name}")
                    elif phase == "verify" and item.name in {"ci-reports", "backend-verification.tar.gz"}:
                        archive.add(item, arcname=f"backend/target/{item.name}")
        print(json.dumps(result), flush=True)
        return code


if __name__ == "__main__":
    raise SystemExit(main())
