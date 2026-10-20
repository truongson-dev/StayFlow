"""Exercise cache misses and temporary credential cleanup without registry writes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class ToolchainTests(unittest.TestCase):
    def run_pull(self, *, cached=False, pull_code=0, image=None):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            shutil.copy(Path(__file__).resolve().parents[1] / "toolchain.sh", root)
            pinned = "registry.example/ci/android@sha256:" + "a" * 64
            (root / "config.json").write_text(json.dumps({"androidImage": image or pinned}))
            docker = root / "docker"
            docker.write_text('''#!/usr/bin/env python3
import json, os, pathlib, sys
args = sys.argv[1:]
with open(os.environ['CALLS'], 'a') as log:
    log.write(json.dumps(args) + '\\n')
if args[:2] == ['image', 'inspect']:
    sys.exit(0 if os.environ['CACHED'] == '1' else 1)
assert args[0] == '--config'
auth = pathlib.Path(args[1])
assert auth.is_dir()
if args[2] == 'login':
    assert sys.stdin.read() == 'fixture-token'
    (auth / 'config.json').write_text('fixture credential')
elif args[2] == 'pull':
    assert (auth / 'config.json').exists()
    sys.exit(int(os.environ['PULL_CODE']))
else:
    raise AssertionError(args)
''')
            docker.chmod(0o755)
            env = {**os.environ, "PATH": f"{root}:{os.environ['PATH']}",
                   "TMPDIR": str(root), "CALLS": str(root / "calls"),
                   "CACHED": "1" if cached else "0", "PULL_CODE": str(pull_code)}
            env.pop("REGISTRY_USER", None)
            env.pop("REGISTRY_TOKEN", None)
            if not cached:
                env.update(REGISTRY_USER="fixture", REGISTRY_TOKEN="fixture-token")
            result = subprocess.run(["bash", str(root / "toolchain.sh")], env=env,
                                    capture_output=True, text=True)
            calls = [json.loads(line) for line in (root / "calls").read_text().splitlines()] if (root / "calls").exists() else []
            for call in calls:
                if call[0] == "--config":
                    self.assertFalse(Path(call[1]).exists(), "Temporary credentials survived")
            self.assertNotIn("fixture-token", result.stdout + result.stderr)
            return result.returncode, calls, pinned

    def test_cache_hit_needs_no_credentials(self):
        code, calls, image = self.run_pull(cached=True)
        self.assertEqual(code, 0)
        self.assertEqual(calls, [["image", "inspect", image]])

    def test_cache_miss_pulls_exact_digest(self):
        code, calls, image = self.run_pull()
        self.assertEqual(code, 0)
        self.assertEqual(calls[-1][2:], ["pull", image])

    def test_pull_failure_fails_and_removes_credentials(self):
        code, _, _ = self.run_pull(pull_code=17)
        self.assertEqual(code, 17)

    def test_mutable_tag_is_rejected(self):
        code, calls, _ = self.run_pull(image="registry.example/ci/android:latest")
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
