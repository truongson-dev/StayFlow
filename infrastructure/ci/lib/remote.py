"""The SSH transport the backend and frontend lanes use to reach the leased test-server worker.

`state` is the lane's private directory holding the `key`, `known_hosts` and control `socket`.
"""
import os
from pathlib import Path
import subprocess


def identity():
    keys = ("CI_REPOSITORY", "CI_SOURCE_SHA", "CI_RUN_ID", "CI_RUN_ATTEMPT", "CI_EVENT", "CI_REF", "CI_BASE_REF", "BASE_SHA")
    return {key: os.environ[key] for key in keys if key in os.environ}


def enabled():
    if os.environ.get("CI_REMOTE_ENABLED") != "true" or os.environ.get("CI_REF", "").startswith("refs/heads/release/"):
        return False
    if os.environ.get("CI_EVENT") == "workflow_dispatch":
        return True
    return (os.environ.get("CI_EVENT") == "pull_request"
            and os.environ.get("CI_BASE_REF") == "develop"
            and bool(os.environ.get("CI_REPOSITORY"))
            and os.environ.get("CI_HEAD_REPOSITORY") == os.environ.get("CI_REPOSITORY")
            and bool(os.environ.get("CI_HEAD_REF")))


def ssh_args(state):
    state = Path(state)
    return ["ssh", "-i", str(state / "key"), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes",
            "-o", "StrictHostKeyChecking=yes", "-o", f"UserKnownHostsFile={state / 'known_hosts'}",
            "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=3", "-o", "ServerAliveCountMax=3",
            "-S", str(state / "socket")]


def control_args(state):
    """A separate connection, so large Git transfers cannot starve lease heartbeats."""
    return [*ssh_args(state)[:-2], "-S", "none"]


def disconnect(state):
    subprocess.run([*ssh_args(state), "-O", "exit", os.environ["CI_REMOTE_HOST"]],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
