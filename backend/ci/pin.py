#!/usr/bin/env python3
"""Pin the image a staged rc ran and resolve the final rc's image for production.

    pin.py publish   # Staging, after the rc environment is up
    pin.py resolve   # Prod seal on the release head (infrastructure/deployment/production/seal.py precondition)

The logic lives in infrastructure/ci/lib/pin.py, shared with the prod seal; this file is only the command line.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infrastructure/ci"))
from lib import outputs, pin  # noqa: E402


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("publish", "resolve"):
        sys.exit(__doc__)
    if sys.argv[1] == "publish":
        name, record = pin.publish()
        print(f"Pinned {record['tag']} -> {record['image']} ({name})")
        return
    tag, record = pin.resolve()
    outputs.write(tag=tag, image=record["image"], ci_run_url=record["ci_run_url"])
    print(f"Release head ships {tag}: {record['image']} (staged by {record['staging_run_url']})")


if __name__ == "__main__":
    main()
