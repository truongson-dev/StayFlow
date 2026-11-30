"""Bounded, verified cleanup for this job's disposable PostgreSQL fixtures."""
import json
import subprocess
import time

# srv: the job container id is the owner, and the frontend orphan sweep removes the fixtures of a dead owner.
OWNER_LABEL = "io.stayflow.ci.owner"
# Dedicated worker (--host-fixtures): the SSH lease owns the fixtures and infrastructure/ci/runner/remote-host.py removes them with
# the lease. They never carry OWNER_LABEL, so no owner-based sweep can take them from a running job.
LEASE_LABEL = "io.stayflow.ci.remote"


def scope_label(host_fixtures):
    return LEASE_LABEL if host_fixtures else OWNER_LABEL


def remove_fixture(name, owner, budget=180, label=OWNER_LABEL):
    started = time.monotonic()
    deadline = started + budget
    phases = {}

    def run(*args, limit=30):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(f"Fixture cleanup exceeded {budget}s: {name}")
        return subprocess.run(["docker", *args], capture_output=True, text=True,
                              timeout=min(limit, remaining))

    def inspect(kind, identifier):
        result = run(kind, "inspect", identifier)
        if result.returncode == 0:
            return json.loads(result.stdout)[0]
        if any(marker in result.stderr.lower() for marker in
               ("no such container:", "no such object:", "no such volume")):
            return None
        raise RuntimeError(f"Docker {kind} inspect failed: {result.stderr.strip()}")

    obj = inspect("container", name)
    if obj is None:
        return {"absent": True, "seconds": round(time.monotonic() - started, 2)}
    if obj["Config"]["Labels"].get(label) != owner:
        raise ValueError(f"Refusing to remove a fixture owned by another job: {name}")
    cid = obj["Id"]
    volumes = [m["Name"] for m in obj.get("Mounts", []) if m["Type"] == "volume"]
    errors = []
    # Stop separately so diagnostics distinguish process shutdown from filesystem removal.
    if obj["State"]["Running"]:
        tick = time.monotonic()
        try:
            result = run("stop", "--time", "10", cid)
            if result.returncode:
                errors.append(result.stderr.strip())
        except subprocess.TimeoutExpired:
            errors.append("stop client timed out; force removal will reconcile daemon state")
        phases["stop_seconds"] = round(time.monotonic() - tick, 2)
    tick = time.monotonic()
    try:
        result = run("rm", "-fv", cid, limit=120)
        if result.returncode:
            errors.append(result.stderr.strip())
    except subprocess.TimeoutExpired:
        errors.append("remove client timed out; waiting for daemon completion")
    # Killing a timed-out Docker CLI does not cancel removal in the daemon.
    # Do not issue another rm while the first one is still in progress.
    while inspect("container", cid) is not None:
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Fixture remains after cleanup: {name}; {errors}")
        time.sleep(1)
    phases["remove_seconds"] = round(time.monotonic() - tick, 2)
    for volume in volumes:
        if inspect("volume", volume) is not None:
            result = run("volume", "rm", volume)
            if result.returncode:
                raise RuntimeError(f"Fixture volume removal failed: {result.stderr.strip()}")
            if inspect("volume", volume) is not None:
                raise RuntimeError(f"Fixture volume remains: {volume}")
    return {**phases, "seconds": round(time.monotonic() - started, 2),
            "volumes_removed": len(volumes), "diagnostics": errors}
