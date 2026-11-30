#!/usr/bin/env python3
"""Count backend requests and 5xx answers in the JSON access log of the private nginx.

Reads JSON lines on stdin (nginx/conf.d/stayflow.conf, log_format stayflow_json) and prints KEY=VALUE lines:

    total=<requests since --since on the visitor listeners>
    errors=<those answered 5xx: 500-599, so 502/503/504 count; 4xx never do>
    error=<time status METHOD path upstream_status>      (the first --limit errors, oldest first)

Only whitelisted fields are printed. The log never holds a query string, headers or bodies, and the nginx map already
masks guest codes in the path; this script prints nothing else, so a report cannot leak what the log does not hold.
"""
import argparse
import datetime
import json
import re
import sys

VISITOR_LISTENERS = {"public", "trusted"}
# Probes and internal paths are not visitor traffic.
EXCLUDED_PREFIXES = ("/actuator/", "/__live")
SAFE = re.compile(r"[^\x21-\x7e]")


def clean(value, limit):
    """One printable token: control characters and spaces become '_', long values are cut."""
    return SAFE.sub("_", str(value))[:limit]


def parse(line):
    try:
        row = json.loads(line)
    except ValueError:
        return None
    if not isinstance(row, dict):
        return None
    try:
        return {
            "ts": float(row["ts"]),
            "status": int(row["status"]),
            "method": clean(row.get("method", "-"), 12),
            "path": clean(row.get("path", "-"), 120),
            "up": clean(row.get("us", "-") or "-", 24),
            "listener": row.get("lis", ""),
        }
    except (KeyError, TypeError, ValueError):
        return None


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--since", type=float, required=True, help="epoch seconds; older lines are ignored")
    parser.add_argument("--limit", type=int, default=5, help="how many error lines to print (default 5)")
    args = parser.parse_args(argv)

    total = 0
    errors = []
    error_count = 0
    for line in sys.stdin:
        row = parse(line)
        if row is None or row["ts"] < args.since or row["listener"] not in VISITOR_LISTENERS:
            continue
        if row["path"].startswith(EXCLUDED_PREFIXES):
            continue
        total += 1
        if 500 <= row["status"] <= 599:
            error_count += 1
            if len(errors) < args.limit:
                when = datetime.datetime.fromtimestamp(row["ts"]).astimezone().strftime("%Y-%m-%d %H:%M:%S")
                errors.append(f"{when} {row['status']} {row['method']} {row['path']} {row['up']}")
    print(f"total={total}")
    print(f"errors={error_count}")
    for item in errors:
        print(f"error={item}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
