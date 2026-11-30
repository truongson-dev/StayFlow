#!/usr/bin/env python3
"""Compile-only provenance. This is never test, security or release evidence."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "backend/target"


def sha256(path):
    with path.open("rb") as stream:
        digest = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def identity():
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    expected = os.environ.get("CI_SOURCE_SHA", sha)
    if sha != expected:
        raise ValueError("Checkout does not match requested source SHA")
    return {"schema": 1, "repository": os.environ.get("CI_REPOSITORY", "local"),
            "sha": sha, "run": os.environ.get("CI_RUN_ID", "local"),
            "attempt": os.environ.get("CI_RUN_ATTEMPT", "1"),
            "event": os.environ.get("CI_EVENT", "local"),
            "ref": os.environ.get("CI_REF", ""), "base": os.environ.get("CI_BASE_REF", "")}


def source_hash():
    digest = hashlib.sha256()
    paths = subprocess.check_output(["git", "ls-files", "-z", "backend"], cwd=ROOT).split(b"\0")
    for name in sorted(filter(None, paths)):
        digest.update(name)
        path = ROOT / os.fsdecode(name)
        digest.update(sha256(path).encode())
    return digest.hexdigest()


def tree_hash(path):
    digest = hashlib.sha256()
    files = sorted(path.rglob("*"))
    if not any(item.is_file() for item in files):
        raise ValueError(f"Missing compiled classes: {path.name}")
    for item in files:
        if item.is_file():
            digest.update(item.relative_to(path).as_posix().encode())
            digest.update(sha256(item).encode())
    return digest.hexdigest()


def stamp():
    jars = list(TARGET.glob("*.jar"))
    if len(jars) != 1:
        raise ValueError("Expected exactly one application JAR")
    data = identity() | {"sourceSha256": source_hash(), "jar": jars[0].name, "jarSha256": sha256(jars[0]),
                         "testsSha256": sha256(TARGET / "backend-tests.tar.gz"),
                         "classesSha256": tree_hash(TARGET / "classes"),
                         "testClassesSha256": tree_hash(TARGET / "test-classes")}
    (TARGET / "compiled.json").write_text(json.dumps(data, sort_keys=True))
    transport = TARGET / "e2e-compiled"
    transport.mkdir(exist_ok=True)
    shutil.copy2(jars[0], transport / jars[0].name)
    (transport / "compiled.json").write_text(json.dumps(data, sort_keys=True))


def validate():
    data = json.loads((TARGET / "compiled.json").read_text())
    if any(data.get(key) != value for key, value in identity().items()):
        raise ValueError("Compiled inputs belong to another checkout or producer")
    if Path(data["jar"]).name != data["jar"] or not data["jar"].endswith(".jar"):
        raise ValueError("Invalid compiled JAR name")
    actual = {"sourceSha256": source_hash(), "jarSha256": sha256(TARGET / data["jar"]),
              "testsSha256": sha256(TARGET / "backend-tests.tar.gz"),
              "classesSha256": tree_hash(TARGET / "classes"),
              "testClassesSha256": tree_hash(TARGET / "test-classes")}
    if any(data.get(key) != value for key, value in actual.items()):
        raise ValueError("Compiled inputs have changed since compilation")
    return 0


def plan():
    checks = os.environ["CI_BACKEND_CHECKS"]
    if checks not in {"true", "false"}:
        raise ValueError("Invalid backend compilation plan")
    data = identity() | {"checks": checks == "true"}
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / "compile-plan.json").write_text(json.dumps(data, sort_keys=True))


if __name__ == "__main__":
    {"stamp": stamp, "validate": validate, "plan": plan}[sys.argv[1]]()
