#!/usr/bin/env python3
"""Compile once; run isolated test partitions and the JAR scan in the same job."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import subprocess
import tempfile
import tarfile
import threading
import time

from compiled import validate
from fixtures import remove_fixture, scope_label
from portfolio import inventory
from impact import selection
from timings import bounded_count, collect

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
REPORTS = BACKEND / "target/ci-reports"
IMAGE = "postgres:16.14-alpine"
children, containers, results = [], [], {}
lock = threading.Lock()
stopping = threading.Event()


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=120).strip()


def command(args, log, cwd=ROOT, env=None):
    if stopping.is_set():
        return 130
    with log.open("w") as output:
        child = subprocess.Popen(args, cwd=cwd, env=env, stdout=output, stderr=subprocess.STDOUT,
                                 start_new_session=True)
        with lock:
            children.append(child)
        return child.wait()


def timed(name, operation):
    start = time.monotonic()
    try:
        code = operation()
    except Exception as error:
        print(f"{name}: {type(error).__name__}: {error}", flush=True)
        code = 1
    results[name] = {"code": code, "seconds": round(time.monotonic() - start, 2)}
    print(f"{name}: exit={code}, {results[name]['seconds']}s", flush=True)
    return code


# Test JVMs per suite: --host-fixtures marks the dedicated test-server worker (32 cores, 60 GB, up to 8
# suites at once); srv keeps 2 CPUs per JVM on its shared vCPUs.
JAVA_TEST_OPTIONS = {False: "-Xmx2g -XX:ActiveProcessorCount=2", True: "-Xmx3g -XX:ActiveProcessorCount=4"}


def fixture_owner(host_fixtures):
    """Whoever's death orphans the fixtures: the worker lease, or the srv job container."""
    if host_fixtures:
        # remote-host.py sets the lease; it removes the labelled fixtures with the lease, never an owner-based sweep.
        owner = os.environ.get("CI_WORKER_LEASE", "")
        if not re.fullmatch(r"[a-f0-9]{32}", owner):
            raise ValueError("Expected a dedicated worker lease")
        return owner
    owner = docker("inspect", "--format", "{{.Id}}", os.environ["HOSTNAME"])
    if not re.fullmatch(r"[a-f0-9]{64}", owner):
        raise ValueError("Expected a private CI job container")
    return owner


def suite(name, tier, shard, port, owner, scratch, host_fixtures=False):
    work = scratch / name
    work.mkdir()
    for path in ("pom.xml", "mvnw", ".mvn", "src"):
        (work / path).symlink_to(BACKEND / path)
    (work / "target").mkdir()
    shutil.copy2(BACKEND / "target/backend-tests.tar.gz", work / "target/backend-tests.tar.gz")
    env = {key: value for key, value in os.environ.items() if not key.startswith("AUTH_TEST_DATABASE_")}
    env["JAVA_TOOL_OPTIONS"] = JAVA_TEST_OPTIONS[host_fixtures]
    try:
        if tier in ("integration", "migration"):
            password = secrets.token_hex(20)
            container = f"stayflow-be-{owner[:12]}-{name}"
            with lock:
                containers.append(container)
            volume = f"{container}-data"
            label = scope_label(host_fixtures)
            docker("volume", "create", "--label", f"{label}={owner}",
                   "--label", "io.stayflow.ci.kind=postgres",
                   "--label", "io.stayflow.ci.component=backend", volume)
            network = ["-p", "127.0.0.1::5432"] if host_fixtures else ["--network", f"container:{owner}"]
            database_port = 5432 if host_fixtures else port
            docker("run", "-d", "--name", container, "--label", f"{label}={owner}",
                   "--mount", f"type=volume,source={volume},target=/var/lib/postgresql/data",
                   *network, "--memory", "256m", "--pull", "never",
                   "-e", "POSTGRES_USER=ci", "-e", f"POSTGRES_PASSWORD={password}", "-e", "POSTGRES_DB=ci",
                   IMAGE, "postgres", "-p", str(database_port), "-h", "*" if host_fixtures else "127.0.0.1", "-c", "fsync=off")
            if host_fixtures:
                port = int(docker("port", container, "5432/tcp").rsplit(":", 1)[1])
            for _ in range(120):
                if stopping.is_set():
                    return 130
                if subprocess.run(["docker", "exec", container, "pg_isready", "-U", "ci", "-p", str(database_port)],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                    break
                time.sleep(0.5)
            else:
                raise RuntimeError("Disposable PostgreSQL did not become ready")
            env.update(AUTH_TEST_DATABASE_URL=f"jdbc:postgresql://127.0.0.1:{port}/ci",
                       AUTH_TEST_DATABASE_USERNAME="ci", AUTH_TEST_DATABASE_PASSWORD=password)
        return command(["python3", str(BACKEND / "ci/test.py"), tier,
                        "--compiled", "--workdir", str(work), *(["--shard", shard] if shard else []),
                        *(["--selection-file", str(REPORTS / "test-impact.json")] if tier == "integration" else [])],
                       scratch / f"{name}.log", env=env)
    finally:
        source = work / "target/surefire-reports"
        if source.exists():
            shutil.copytree(source, REPORTS / "tests" / name, dirs_exist_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--compiled", action="store_true")
    parser.add_argument("--host-fixtures", action="store_true", help="Dedicated SSH worker; publish disposable DBs only on loopback")
    parser.add_argument("--tests-only", action="store_true", help="Coordinator must run application CVE scan separately")
    args = parser.parse_args()
    scratch = Path(tempfile.mkdtemp(prefix="backend-suites-", dir=os.environ["RUNNER_TEMP"]))
    executor = None
    owner = None
    compile_stage = "compiled-input-validation" if args.compiled else "compile"
    expected = {compile_stage, "small", "migration", "cve", "cleanup"}
    if args.tests_only:
        expected.remove("cve")
    try:
        catalog = inventory(BACKEND)
        impact = selection(ROOT, catalog)
        integration_count = min(bounded_count(os.environ.get("BE_INTEGRATION_SHARDS"), 3), len(impact["integration"]))
        if integration_count < 1:
            raise ValueError("Integration impact selection must not be empty")
        expected.update(f"integration-{index}" for index in range(1, integration_count + 1))
        REPORTS.mkdir(parents=True, exist_ok=True)
        (REPORTS / "test-impact.json").write_text(json.dumps(impact, indent=2))
        (REPORTS / "test-portfolio.json").write_text(json.dumps(catalog, indent=2))
        owner = fixture_owner(args.host_fixtures)
        if subprocess.run(["docker", "image", "inspect", IMAGE], stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL).returncode:
            docker("pull", IMAGE)  # An evicted image cache is a normal cold start.
        compiled = timed(compile_stage, validate if args.compiled else
                         lambda: command(["bash", "backend/ci/build.sh"], scratch / "compile.log"))
        REPORTS.mkdir(parents=True, exist_ok=True)
        (REPORTS / "test-impact.json").write_text(json.dumps(impact, indent=2))
        (REPORTS / "test-portfolio.json").write_text(json.dumps(catalog, indent=2))
        if compiled == 0:
            jars = list((BACKEND / "target").glob("*.jar"))
            if len(jars) != 1:
                raise ValueError("Expected exactly one checked application JAR")
            if not args.tests_only:
                (BACKEND / "target/scan").mkdir(exist_ok=True)
                scan_jar = BACKEND / "target/scan" / jars[0].name
                if not scan_jar.exists():
                    os.link(jars[0], scan_jar)
            executor = ThreadPoolExecutor(max_workers=bounded_count(os.environ.get("BE_TEST_PARALLELISM"), 5))
            # The base of the pyramid never starts PostgreSQL. Its result arrives independently
            # of the service/API shards; migration keeps its own database and report.
            partitions = [("small", "small", ""), *[
                (f"integration-{index}", "integration", f"{index}/{integration_count}")
                for index in range(1, integration_count + 1)], ("migration", "migration", "")]
            futures = [executor.submit(timed, name, lambda n=name, t=tier, s=shard, p=15430+i:
                                       suite(n, t, s, p, owner, scratch, args.host_fixtures))
                       for i, (name, tier, shard) in enumerate(partitions)]
            if not args.tests_only:
                futures.append(executor.submit(timed, "cve", lambda: command(
                    ["bash", "backend/ci/scan.sh", "cve"], scratch / "cve.log")))
            for future in as_completed(futures):
                future.result()  # Never cancel the other suites for one failed check.
    finally:
        stopping.set()
        for child in children:
            if child.poll() is None:
                try:
                    os.killpg(child.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
        for child in children:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait()
        if executor:
            executor.shutdown(wait=True, cancel_futures=True)
        REPORTS.mkdir(parents=True, exist_ok=True)

        def cleanup():
            outcomes = {}
            failed = False
            for container in containers:
                try:
                    log = subprocess.run(["docker", "logs", "--timestamps", container],
                                         capture_output=True, text=True, timeout=15)
                    (REPORTS / f"{container}.postgres.log").write_text(log.stdout + log.stderr)
                except subprocess.TimeoutExpired:
                    pass  # Cleanup still runs if log collection is slow.
                try:
                    outcomes[container] = remove_fixture(container, owner, label=scope_label(args.host_fixtures))
                except Exception as error:
                    failed = True
                    outcomes[container] = {"error": f"{type(error).__name__}: {error}"}
                print(f"cleanup {container}: {outcomes[container]}", flush=True)
            (REPORTS / "cleanup.json").write_text(json.dumps(outcomes, indent=2))
            return 1 if failed else 0

        timed("cleanup", cleanup)
        collect(REPORTS / "tests", os.environ.get("BE_TEST_TIMINGS", str(BACKEND / ".ci-cache/test-timings.json")))
        for log in scratch.glob("*.log"):
            shutil.copy2(log, REPORTS / log.name)
        (REPORTS / "verify-timing.json").write_text(json.dumps(results, indent=2))
        # One upload avoids a separate HTTP round trip for each small test report.
        with tarfile.open(BACKEND / "target/backend-verification.tar.gz", "w:gz") as archive:
            archive.add(REPORTS, arcname="ci-reports")
        shutil.rmtree(scratch)
    if set(results) != expected or any(result["code"] != 0 for result in results.values()):
        raise SystemExit("Required compilation, test partitions and JAR scan did not all succeed")


if __name__ == "__main__":
    def interrupted(signum, _frame):
        stopping.set()
        raise KeyboardInterrupt(f"CI cancelled by signal {signum}")
    signal.signal(signal.SIGTERM, interrupted)
    main()
