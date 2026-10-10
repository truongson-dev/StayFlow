"""Run the pinned scanner image from Docker cache, without apk setup in every job."""
import json
from pathlib import Path
import socket
import subprocess
import sys

IMAGE = "semgrep/semgrep:1.177.0@sha256:acaac22ffc7b7cc5926de0751b223bce0b2491c33d18422fa72f632c78d81198"


def command(scope, parent, root):
    if scope not in ("backend", "frontend"):
        raise ValueError("Expected backend or frontend")
    workspace = next((mount for mount in parent["Mounts"] if mount["Destination"] == root), None)
    if not workspace or workspace["Type"] != "volume" or workspace["Name"] != parent["Name"].lstrip("/"):
        raise ValueError("Expected the private runner workspace volume")
    owner = parent["Id"]
    script = "backend/ci/scan.sh" if scope == "backend" else "frontend/tooling/ci/scan.sh"
    return ["docker", "run", "--rm", "--pull=never", "--init",
            "--name", f"stayflow-sast-{owner[:12]}",
            "--label", f"io.stayflow.ci.owner={owner}",
            "--label", f"io.stayflow.ci.component={scope}",
            "--mount", f"type=volume,source={workspace['Name']},target={root}",
            "--workdir", root, "--entrypoint", "bash", IMAGE, script, "sast"]


def main(scope):
    root = str(Path(__file__).resolve().parents[2])
    parent = json.loads(subprocess.check_output(["docker", "inspect", socket.gethostname()], text=True))[0]
    args = command(scope, parent, root)
    if subprocess.run(["docker", "image", "inspect", IMAGE], stdout=subprocess.DEVNULL,
                      stderr=subprocess.DEVNULL).returncode:
        subprocess.run(["docker", "pull", IMAGE], check=True)
    return subprocess.run(args).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
