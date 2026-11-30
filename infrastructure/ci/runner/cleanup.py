#!/usr/bin/python3
"""Daily cleanup of identified CI objects in the dedicated rootless Docker engine."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess

DOCKER = ["docker", "--host", "unix:///run/user/20000/docker.sock"]
RETENTION_SECONDS = 86400
# Build outputs (pushed to the registry, or loaded by hand) are never pulled back by a job: the registry or the host
# that runs them keeps the copy. Pinned CI tool images carry date or version tags and never match.
BUILD_OUTPUT_TAG = re.compile(r"[0-9a-f]{7,40}|manual-[A-Za-z0-9._-]+|<none>")
BUILD_OUTPUT_SECONDS = 7 * 86400
LEGACY_VOLUMES = Path("/opt/stacks/infrastructure/gitea-runner/data/legacy-ci-volumes.json")


def docker(*args):
    return subprocess.check_output([*DOCKER, *args], text=True, timeout=180)


def old(created, now, retention=RETENTION_SECONDS):
    try:
        timestamp = datetime.fromisoformat(created.replace("Z", "+00:00")).timestamp()
        return now - timestamp > retention
    except (ValueError, TypeError):
        return False


def disposable_volume(obj, legacy):
    name = obj["Name"]
    labels = obj.get("Labels") or {}
    return (name.startswith("GITEA-ACTIONS-TASK-") or name in legacy or
            (labels.get("io.stayflow.ci.kind") == "postgres" and
             re.fullmatch(r"[a-f0-9]{64}", labels.get("io.stayflow.ci.owner", "")) is not None))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    now = datetime.now(timezone.utc).timestamp()
    legacy = json.loads(LEGACY_VOLUMES.read_text()) if LEGACY_VOLUMES.exists() else []
    if not isinstance(legacy, list) or any(not isinstance(n, str) or not re.fullmatch(r"[a-f0-9]{64}", n) for n in legacy):
        raise ValueError("Legacy allowlist must contain explicitly reviewed anonymous volume IDs")
    errors = []

    def remove(*command):
        print(json.dumps({"dry_run": args.dry_run, "command": list(command)}), flush=True)
        if not args.dry_run:
            try:
                docker(*command)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
                errors.append(str(error))

    for cid in docker("ps", "-aq", "--filter", "status=exited").split():
        obj = json.loads(docker("inspect", cid))[0]
        if obj["Name"].lstrip("/").startswith("GITEA-ACTIONS-TASK-") and old(obj["Created"], now):
            remove("rm", cid)
    # Docker refuses removal if a container acquires the volume after this snapshot.
    for name in docker("volume", "ls", "-q", "--filter", "dangling=true").split():
        obj = json.loads(docker("volume", "inspect", name))[0]
        if disposable_volume(obj, legacy) and old(obj["CreatedAt"], now):
            remove("volume", "rm", name)
    remove("image", "prune", "-f", "--filter", "until=168h")
    in_use = {json.loads(docker("inspect", cid))[0]["Image"] for cid in docker("ps", "-aq").split()}
    for line in docker("images", "--no-trunc", "--format", "{{.ID}} {{.Repository}} {{.Tag}}").splitlines():
        image, repository, tag = line.split(" ", 2)
        if image in in_use or repository == "<none>" or not BUILD_OUTPUT_TAG.fullmatch(tag):
            continue
        if old(json.loads(docker("image", "inspect", image))[0]["Created"], now, BUILD_OUTPUT_SECONDS):
            remove("rmi", image if tag == "<none>" else f"{repository}:{tag}")
    # daemon.json sets builder gc defaultKeepStorage 20GB but the daemon never enforced it; BuildKit drops the least
    # recently used records first, so the layers current builds reuse stay.
    remove("builder", "prune", "-f", "--max-used-space", "20GB")
    for error in errors:
        print(error, flush=True)
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
