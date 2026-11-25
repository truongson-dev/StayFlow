"""YAML syntax of every deployment Compose file. Run from the repository root.

`docker compose config` is no use here: the files use `${VAR:?}`, so a missing env is an error and the env lives on the
real host. YAML syntax is what remains to check, and on its own it catches a bad indent.
"""
import pathlib
import sys

import yaml

fail = 0
for f in sorted(pathlib.Path("infrastructure/deployment").rglob("*.yml")):
    try:
        yaml.safe_load(f.read_text())
    except yaml.YAMLError as e:
        print(f"::error file={f}::YAML hỏng: {e}")
        fail = 1
sys.exit(fail)
