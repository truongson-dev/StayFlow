#!/usr/bin/env python3
"""Gate the packaged Console landing image using its real unprivileged Node server."""
import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path
from urllib.parse import quote

ROOT = "/app/app/console/public"
STATIC_ROOT = "/app/app/console/.next/static"


def docker(*args):
    return subprocess.run(["docker", *args], check=True, capture_output=True, timeout=60).stdout


def asset_url(path, base="/console"):
    for root, prefix in ((ROOT, ""), (STATIC_ROOT, "/_next/static")):
        if path.startswith(root + "/"):
            return "http://127.0.0.1:3000" + base + prefix + "/" + quote(path[len(root) + 1:], safe="/")
    raise ValueError("Asset is outside the static roots")


def require_missing_file_rejected(container, base):
    url = "http://127.0.0.1:3000" + base + "/landing-page/missing-static-file.svg"
    status = docker("exec", container, "node", "-e",
                    "fetch(process.argv[1]).then(r=>console.log(r.status))", url).decode().strip()
    if status != "404":
        raise RuntimeError("A missing static file must return 404")


def probe(image):
    container = docker("run", "--detach", "--network", "none", image).decode().strip()
    try:
        base = docker("exec", container, "node", "-p",
                      "require('/app/app/console/.next/required-server-files.json').config.basePath").decode().strip()
        for attempt in range(50):
            try:
                docker("exec", container, "wget", "-q", "-O", "-", "http://127.0.0.1:3000" + base + "/login")
                break
            except subprocess.CalledProcessError:
                if attempt == 49:
                    raise RuntimeError("Console landing Node did not become ready") from None
                time.sleep(0.1)
        uid = int(docker("exec", "--user", "node", container, "id", "-u"))
        if uid == 0:
            raise RuntimeError("Asset readability must be checked as an unprivileged worker")
        runtime_uid = int(docker("exec", container, "id", "-u"))
        if runtime_uid != uid:
            raise RuntimeError("The running worker identity differs from the readability check")
        paths = {}
        for kind, permission in (("f", "-r"), ("d", "-x")):
            expected = docker("exec", container, "find", ROOT, STATIC_ROOT, "-type", kind, "-print").decode().splitlines()
            readable = docker("exec", "--user", "node", container, "find", ROOT, STATIC_ROOT, "-type", kind,
                              "-exec", "test", permission, "{}", ";", "-print").decode().splitlines()
            if set(expected) != set(readable):
                raise RuntimeError("Static files or directories are inaccessible to the Node server")
            paths[kind] = sorted(expected)
        if not paths["f"]:
            raise RuntimeError("Console landing image contains no static files")
        assets = []
        for path in paths["f"]:
            expected = docker("exec", container, "cat", path)
            actual = docker("exec", container, "wget", "-q", "-O", "-", asset_url(path, base))
            digest = hashlib.sha256(expected).hexdigest()
            if hashlib.sha256(actual).hexdigest() != digest:
                raise RuntimeError(f"Console landing HTTP response differs from the packaged asset: {path}")
            assets.append({"path": asset_url(path, base).removeprefix("http://127.0.0.1:3000"), "sha256": digest, "bytes": len(expected)})
        require_missing_file_rejected(container, base)
        image_id = docker("image", "inspect", image, "--format", "{{.Id}}").decode().strip()
        return {"image": image, "imageId": image_id, "workerUid": uid,
                "files": len(paths["f"]), "directories": len(paths["d"]),
                "allWorkerReadable": True, "allOriginHttpBytesMatch": True, "assets": assets}
    finally:
        docker("rm", "--force", container)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    try:
        result = probe(args.image)
    except (subprocess.SubprocessError, RuntimeError, ValueError) as error:
        # Do not dump Docker responses, container logs or environment values into CI.
        raise SystemExit(f"Console landing asset verification failed: {type(error).__name__}") from None
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2) + "\n")
    print(f"Console landing assets verified: {result['files']} files, worker uid {result['workerUid']}")


if __name__ == "__main__":
    main()
