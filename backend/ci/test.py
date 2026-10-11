#!/usr/bin/env python3
"""Run a required test suite; optionally reuse CI classes and balance integration jobs."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

from portfolio import inventory
from timings import read_weights



def shards(root: Path, count: int, selected=None) -> list[list[str]]:
    weights = read_weights(os.environ.get("BE_TEST_TIMINGS", str(Path(__file__).resolve().parents[1] / ".ci-cache/test-timings.json")))
    classes = inventory(root)["integration"] if selected is None else selected
    if len(classes) < count:
        raise ValueError("Not enough integration classes for nonempty shards")
    groups = [[] for _ in range(count)]
    totals = [0.0] * count
    # New classes receive a conservative weight and are never silently omitted.
    for name in sorted(classes, key=lambda name: (-weights.get(name, 15.0), name)):
        index = min(range(count), key=lambda i: (totals[i], i))
        groups[index].append(name)
        totals[index] += weights.get(name, 15.0)
    return groups


def check_reports(directory: Path, selection: list[str]):
    reports = list(directory.glob("TEST-*.xml"))
    totals = dict.fromkeys(("tests", "failures", "errors", "skipped"), 0)
    executed = set()
    for report in reports:
        suite = ET.parse(report).getroot()
        if int(suite.get("tests", "0")):
            executed.add(suite.get("name"))
        for key in totals:
            totals[key] += int(suite.get(key, "0"))
    print(totals)
    if not totals["tests"] or any(totals[key] for key in ("failures", "errors", "skipped")):
        sys.exit("Required CI suite must execute tests with zero failures, errors and skips")
    if selection:
        expected = set(selection)
        if executed != expected:
            sys.exit(f"Shard coverage mismatch: missing={expected - executed}, extra={executed - expected}")


def read_selection(path, catalog):
    data = json.loads(path.read_text())
    if data.get("inventoryIntegration") != sorted(catalog["integration"]):
        raise ValueError("Integration inventory changed after impact selection")
    selected = data.get("integration")
    if (data.get("mode") not in {"full", "impacted"} or not isinstance(selected, list)
            or not selected or any(not isinstance(name, str) for name in selected)
            or len(set(selected)) != len(selected) or not set(selected) <= set(catalog["integration"])):
        raise ValueError("Invalid or stale integration impact selection")
    if data["mode"] == "full" and set(selected) != set(catalog["integration"]):
        raise ValueError("Full selection must contain every integration test")
    return selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", choices=["small", "unit", "integration", "migration", "architecture", "support"])
    parser.add_argument("--selection-file", type=Path, help="Generated PR integration impact report")
    parser.add_argument("--compiled", action="store_true", help="Reuse this CI run's compiled artifact")
    parser.add_argument("--shard", help="Integration partition, e.g. 1/3")
    parser.add_argument("--workdir", type=Path, help="Private copy of compiled inputs for a parallel suite")
    args = parser.parse_args()
    root = args.workdir.resolve() if args.workdir else Path(__file__).resolve().parent.parent
    os.chdir(root)

    catalog = inventory(root)
    groups = {
        "small": "!integration & !migration & !live & !performance",
        "unit": "!integration & !migration & !architecture & !live & !performance",
        "integration": "integration",
        "migration": "migration",
        "architecture": "architecture",
        "support": "!integration & !live & !performance",
    }
    if args.suite in ("integration", "migration", "support"):
        for key in ("URL", "USERNAME", "PASSWORD"):
            if not os.environ.get("AUTH_TEST_DATABASE_" + key):
                parser.error("Set AUTH_TEST_DATABASE_" + key + " for a disposable PostgreSQL database")

    selection = catalog.get(args.suite, [])
    if args.selection_file:
        if args.suite != "integration":
            parser.error("Impact selection only applies to integration tests")
        selection = read_selection(args.selection_file, catalog)
    if args.shard:
        if args.suite != "integration" or not re.fullmatch(r"[1-9]\d*/[1-9]\d*", args.shard):
            parser.error("--shard requires integration and a valid index/count")
        index, count = map(int, args.shard.split("/"))
        if index > count:
            parser.error("Shard index must not exceed count")
        selection = shards(root, count, selection)[index - 1]
        print(f"Integration shard {args.shard}: {','.join(selection)}", flush=True)

    if args.compiled:
        # Every worker owns its classes, reports and database; compile only once in CI.
        archive = root / "target/backend-tests.tar.gz"
        if not archive.is_file() or not archive.stat().st_size:
            sys.exit("Missing compiled test artifact")
        for name in ("classes", "test-classes", "surefire-reports"):
            shutil.rmtree(root / "target" / name, ignore_errors=True)
        subprocess.run(["tar", "-xzf", str(archive), "-C", "target"], check=True)
        if not all((root / "target" / name).is_dir() for name in ("classes", "test-classes")):
            sys.exit("Compiled artifact must contain classes and test-classes")
        goals = ["surefire:test"]
    else:
        goals = ["clean", "test"]  # Local runs always compile current source.
    command = ["./mvnw", "-B", "-ntp", *goals, f"-Dgroups={groups[args.suite]}", "-DfailIfNoTests=true"]
    if selection:
        command.append("-Dtest=" + ",".join(selection))
    subprocess.run(command, check=True)
    check_reports(root / "target/surefire-reports", selection)


if __name__ == "__main__":
    main()
