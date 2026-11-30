#!/usr/bin/env python3
"""Opt-in restrictive-asset regression against a built Console image."""
import argparse
import importlib.util
import json
import subprocess
import tempfile
import uuid
from pathlib import Path

CI = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("console_asset_check", CI / "console_asset_check.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    images = []
    results = {}
    try:
        with tempfile.TemporaryDirectory(prefix="console-permissions-") as directory:
            context = Path(directory)
            assets = context / "assets/restrictive-directory"
            assets.mkdir(parents=True)
            assets.chmod(0o700)
            (assets / "space name.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"/>')
            (assets / "space name.svg").chmod(0o600)
            for owner in ("root", "node"):
                image = f"stayflow-console-permission-test:{uuid.uuid4().hex}"
                images.append(image)
                recipe = context / "Dockerfile"
                recipe.write_text(f"FROM {args.image}\nCOPY --chown={owner}:{owner} assets/ {checker.ROOT}/permission-fixture/\n")
                subprocess.run(["docker", "build", "-t", image, str(context)],
                               check=True, capture_output=True, timeout=300)
                if owner == "root":
                    try:
                        checker.probe(image)
                    except (subprocess.SubprocessError, RuntimeError):
                        results["restrictiveRootOwnedRejected"] = True
                    else:
                        raise AssertionError("Inaccessible root-owned assets unexpectedly passed")
                else:
                    results["nodeOwned"] = checker.probe(image)
    finally:
        for image in images:
            checker.docker("image", "rm", image)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
