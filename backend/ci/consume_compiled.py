#!/usr/bin/env python3
"""Reuse an exact-run compile artifact, never cached validation or release evidence."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import actions  # noqa: E402
from lib.actions import MAX_ARCHIVE  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FALLBACK = 10


class Api(actions.Api):
    def artifact(self, run, name):
        data = self.artifact_bytes(run, name)
        return None if data is None else unpack(data)


def unpack(data):
    """Read two flat files only; never extract paths, links or arbitrary ZIP contents."""
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 2 or sum(item.file_size for item in entries) > MAX_ARCHIVE:
            raise ValueError("Unexpected compile archive size or file count")
        output = {}
        for item in entries:
            if (item.filename != Path(item.filename).name or "\\" in item.filename
                    or item.is_dir() or item.filename in output
                    or (item.external_attr >> 16) & 0o170000 == 0o120000):
                raise ValueError("Unsafe compile archive entry")
            if not (item.filename in {"compiled.json", "compile-plan.json"}
                    or re.fullmatch(r"[A-Za-z0-9_.-]+\.jar", item.filename)):
                raise ValueError("Unexpected compile archive file")
            output[item.filename] = archive.read(item)
        return output


def provenance(data, env, run):
    expected = {"schema": 1, "repository": env["CI_REPOSITORY"], "sha": env["CI_SOURCE_SHA"],
                "run": str(run["id"]), "attempt": str(run["run_attempt"]),
                "event": env["CI_EVENT"], "ref": env["CI_REF"], "base": env.get("CI_BASE_REF", "")}
    if any(data.get(key) != value for key, value in expected.items()):
        raise ValueError("Compile artifact provenance does not match the current producer and checkout")


def matching_runs(api, env):
    query = urllib.parse.urlencode({"head_sha": env["CI_SOURCE_SHA"], "event": env["CI_EVENT"], "limit": 100})
    runs = api.json("/runs?" + query)["workflow_runs"]
    path = "ci-backend.yaml@" + env["CI_REF"]
    return sorted([run for run in runs if run.get("path") == path
                   and run.get("head_sha") == env["CI_SOURCE_SHA"]
                   and run.get("event") == env["CI_EVENT"]
                   and run.get("repository", {}).get("full_name") == env["CI_REPOSITORY"]
                   and (env["CI_EVENT"] != "pull_request" or any(
                       pr.get("base", {}).get("ref") == env.get("CI_BASE_REF")
                       for pr in run.get("pull_requests", [])))], key=lambda run: run["id"], reverse=True)


def consume(api, env, destination, clock=time.monotonic, sleep=time.sleep):
    # 25 minutes fits the producer's 30 minute job budget; timeout is a failure, not a rebuild.
    deadline = clock() + int(env.get("CI_BACKEND_WAIT_SECONDS", "1500"))
    producer = None
    while True:
        if producer is None:
            candidates = matching_runs(api, env)
            if candidates:
                producer = candidates[0]
                print(f'Waiting for backend compilation from run {producer["id"]}', flush=True)
            elif env["CI_EVENT"] == "workflow_dispatch":
                print("Standalone frontend dispatch: compile locally", flush=True)
                return FALLBACK
        else:
            producer = api.json(f'/runs/{producer["id"]}')
        if producer:
            if producer.get("conclusion") in {"failure", "cancelled", "canceled", "timed_out", "skipped"}:
                raise ValueError("Backend producer failed or was cancelled")
            # A build-job-only rerun need not rerun the successful plan job. Its new
            # attempt's compiled manifest is sufficient; never reuse an older attempt's JAR.
            files = api.artifact(producer, "backend-e2e-compiled")
            if files:
                manifest = json.loads(files.get("compiled.json", b"{}"))
                provenance(manifest, env, producer)
                jar = manifest.get("jar", "")
                if set(files) != {"compiled.json", jar} or not jar.endswith(".jar"):
                    raise ValueError("Incomplete compiled JAR artifact")
                if hashlib.sha256(files[jar]).hexdigest() != manifest.get("jarSha256"):
                    raise ValueError("Compiled JAR checksum mismatch")
                destination.mkdir(parents=True, exist_ok=True)
                if any(destination.glob("*.jar")):
                    raise ValueError("Consumer target already contains a JAR")
                with tempfile.NamedTemporaryFile(dir=destination, delete=False) as temporary:
                    temporary.write(files[jar])
                    staging = Path(temporary.name)
                staging.replace(destination / jar)
                print(f'Reused exact-commit backend JAR from run {producer["id"]}', flush=True)
                return 0
            plan_files = api.artifact(producer, "backend-compile-plan")
            if plan_files:
                if set(plan_files) != {"compile-plan.json"}:
                    raise ValueError("Unexpected compile plan contents")
                plan = json.loads(plan_files["compile-plan.json"])
                provenance(plan, env, producer)
                if plan.get("checks") is False:
                    print("Backend plan legitimately skipped compilation: compile locally", flush=True)
                    return FALLBACK
                if plan.get("checks") is not True:
                    raise ValueError("Invalid backend compilation plan")
            if producer.get("status") == "completed":
                raise ValueError("Completed backend producer is missing its compilation artifact")
        if clock() >= deadline:
            raise ValueError("Timed out waiting for backend compilation; refusing a duplicate build")
        sleep(10)


def main():
    env = os.environ
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if sha != env["CI_SOURCE_SHA"]:
        raise ValueError("Frontend checkout does not match requested source SHA")
    return consume(Api(env), env, ROOT / "backend/target")


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, OSError, zipfile.BadZipFile) as error:
        print(f"Cannot reuse backend compilation: {type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)
