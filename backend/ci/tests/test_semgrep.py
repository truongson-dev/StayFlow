"""The scanner may share only its owning job's workspace, never the Docker socket."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("ci_semgrep", Path(__file__).resolve().parents[1] / "semgrep.py")
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class ScannerTests(unittest.TestCase):
    def setUp(self):
        self.root = "/workspace/team/repo"
        self.parent = {"Id": "a" * 64, "Name": "/job-probe", "Mounts": [
            {"Type": "volume", "Name": "job-probe", "Destination": self.root},
            {"Type": "bind", "Source": "/run/docker.sock", "Destination": "/var/run/docker.sock"}]}

    def test_both_lanes_use_same_pinned_image_and_private_workspace(self):
        for scope in ("backend", "frontend"):
            args = scanner.command(scope, self.parent, self.root)
            self.assertIn("--pull=never", args)
            self.assertIn(scanner.IMAGE, args)
            self.assertIn("io.stayflow.ci.owner=" + "a" * 64, args)
            self.assertEqual(args.count("--mount"), 1)
            self.assertNotIn("docker.sock", " ".join(args))
            self.assertEqual(args[-1], "sast")

    def test_foreign_or_bind_workspace_rejected(self):
        for update in ({"Name": "other-job"}, {"Type": "bind"}, {"Destination": "/other"}):
            mount = self.parent["Mounts"][0]
            original = dict(mount)
            mount.update(update)
            with self.assertRaises(ValueError):
                scanner.command("frontend", self.parent, self.root)
            mount.clear()
            mount.update(original)

    def test_invalid_scope_rejected(self):
        with self.assertRaises(ValueError):
            scanner.command("unknown", self.parent, self.root)
