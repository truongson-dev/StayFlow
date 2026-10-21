"""Run cleanup in an isolated workspace, including failed setup paths."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.script = self.root / "frontend/tooling/ci/cleanup.mjs"
        self.script.parent.mkdir(parents=True)
        shutil.copyfile(Path(__file__).resolve().parents[1] / "cleanup.mjs", self.script)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.env = {**os.environ, "PATH": str(self.bin)}
        self.node = shutil.which("node")
        self.output = self.root / "backend/target/build.txt"
        self.cache = self.root / "frontend/app/pwa/.next/cache/keep.txt"
        self.page = self.root / "frontend/app/pwa/.next/server/page.txt"
        for path in (self.output, self.cache, self.page):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("probe")

    def run_cleanup(self, *args):
        return subprocess.run([self.node, str(self.script), *args], env=self.env,
                              capture_output=True, text=True)

    def assert_files_cleaned(self):
        self.assertFalse(self.output.exists())
        self.assertFalse(self.page.exists())
        self.assertTrue(self.cache.exists())

    def test_files_without_docker_is_repeatable_and_preserves_cache(self):
        for _ in range(2):
            result = self.run_cleanup("--files-only")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assert_files_cleaned()

    def test_default_reports_missing_docker_but_still_cleans_files(self):
        result = self.run_cleanup()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ENOENT", result.stderr)
        self.assert_files_cleaned()

    def test_fixture_failure_preserves_diagnostic_and_files_are_independent(self):
        docker = self.bin / "docker"
        docker.write_text("#!/bin/sh\necho 'daemon unavailable' >&2\nexit 1\n")
        docker.chmod(0o755)
        result = self.run_cleanup("--fixtures-only")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("daemon unavailable", result.stderr)
        self.assertTrue(self.output.exists())
        self.assertEqual(self.run_cleanup("--files-only").returncode, 0)
        self.assert_files_cleaned()

    def test_unknown_mode_fails_before_deleting(self):
        result = self.run_cleanup("--typo")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Unknown cleanup mode", result.stderr)
        self.assertTrue(self.output.exists())


FAKE_DOCKER = r'''
import json, os, sys
state = json.load(open(os.environ["FAKE_DOCKER_STATE"]))
args = sys.argv[1:]
owner = "io.stayflow.ci.owner"
def labels(c): return {**state["images"][c["image"]], **c["labels"]}
if args[:1] == ["ps"]:
    wanted = [a.split("=", 1)[1] for i, a in enumerate(args) if i and args[i - 1] == "--filter"]
    def match(c):
        for f in wanted:
            key, _, value = f.partition("=")
            if key not in labels(c) or (value and labels(c)[key] != value):
                return False
        return True
    alive = "-a" not in args and "-aq" not in args
    found = [(i, c) for i, c in state["containers"].items() if match(c) and (c["running"] or not alive)]
    # Only the format the sweep used before owners became run-time labels.
    print("\n".join(labels(c).get(owner, "") if "--format" in args else i for i, c in found))
elif args[:1] == ["inspect"]:
    for i in args[5:]:
        c = state["containers"][i]
        print(i, c["image"], labels(c).get(owner, ""))
elif args[:2] == ["image", "inspect"]:
    print(state["images"][args[-1]].get(owner, ""))
elif args[:1] == ["rm"]:
    with open(os.environ["FAKE_DOCKER_LOG"], "a") as log:
        log.write(args[-1] + "\n")
elif args[:2] == ["volume", "ls"]:
    pass
else:
    sys.exit("unexpected docker " + " ".join(args))
'''


class OwnerLabelTests(unittest.TestCase):
    """The owner label marks job fixtures at run time; containers of a labelled image are never swept."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        docker = self.bin / "docker"
        docker.write_text(f"#!{sys.executable}\n{FAKE_DOCKER}")
        docker.chmod(0o755)
        self.log = self.root / "removed.txt"
        self.log.write_text("")
        self.state = self.root / "state.json"

    def sweep(self, containers, images):
        self.state.write_text(json.dumps({"containers": containers, "images": images}))
        script = Path(__file__).resolve().parents[1] / "cleanup.mjs"
        result = subprocess.run(
            [shutil.which("node"), "--input-type=module", "-e",
             f"import {{ sweepOrphans }} from {json.dumps(script.as_uri())}; sweepOrphans();"],
            env={**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}",
                 "FAKE_DOCKER_STATE": str(self.state), "FAKE_DOCKER_LOG": str(self.log)},
            capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return self.log.read_text().split()

    def test_sweep_keeps_containers_that_inherit_the_owner_from_their_image(self):
        dead_build, dead_job, live_job = "b" * 64, "d" * 64, "e" * 64
        owner = "io.stayflow.ci.owner"
        images = {"release": {owner: dead_build}, "postgres": {}}
        containers = {
            # Staging and production run release images published while builds still set the label.
            "staging": {"image": "release", "labels": {}, "running": True},
            "stopped-release": {"image": "release", "labels": {}, "running": False},
            "orphan": {"image": "postgres", "labels": {owner: dead_job}, "running": False},
            "orphan-on-release": {"image": "release", "labels": {owner: dead_job}, "running": True},
            "fixture": {"image": "postgres", "labels": {owner: live_job}, "running": True},
            live_job: {"image": "postgres", "labels": {}, "running": True},
        }
        self.assertEqual(sorted(self.sweep(containers, images)), ["orphan", "orphan-on-release"])

    def test_sweep_never_sees_fixtures_that_belong_to_a_worker_lease(self):
        # Backend fixtures on the dedicated test worker carry the lease, not an owner: this job's sweep must keep them.
        dead_job = "d" * 64
        lease = "io.stayflow.ci.remote"
        images = {"postgres": {}}
        containers = {
            "backend-fixture": {"image": "postgres", "labels": {lease: "a" * 32}, "running": True},
            "stopped-backend-fixture": {"image": "postgres", "labels": {lease: "a" * 32}, "running": False},
            "orphan": {"image": "postgres", "labels": {"io.stayflow.ci.owner": dead_job}, "running": False},
        }
        self.assertEqual(self.sweep(containers, images), ["orphan"])

    def test_release_image_builds_do_not_set_the_owner_label(self):
        frontend = Path(__file__).resolve().parents[3]
        work = self.root / "frontend"
        for name in ("tooling/ci/image.sh", "tooling/ci/release/web.sh"):
            (work / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(frontend / name, work / name)
        (work / "tooling/ci/artifact.sh").write_text("exit 0\n")
        (work / "tooling/ci/console_asset_check.py").write_text("")
        calls = self.root / "calls.txt"
        for tool in ("docker", "pnpm"):
            (self.bin / tool).write_text(f'#!/bin/sh\necho "{tool} $*" >> "{calls}"\necho {"c" * 64}\n')
            (self.bin / tool).chmod(0o755)
        env = {**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}", "HOSTNAME": "job",
               "FE_IMAGE_PREFIX": "registry/stayflow", "RELEASE_FINGERPRINT": "f" * 64,
               "SOURCE_SHA": "a" * 40, "GITHUB_RUN_ID": "7"}
        for script, args in (("tooling/ci/image.sh", ["build"]), ("tooling/ci/release/web.sh", ["build", "pwa"])):
            result = subprocess.run(["bash", str(work / script), *args], env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
        builds = [line for line in calls.read_text().splitlines() if line.startswith("docker build")]
        self.assertEqual(len(builds), 3, calls.read_text())
        for build in builds:
            self.assertNotIn("io.stayflow.ci.owner", build)
