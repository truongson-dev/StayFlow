"""The srv device is reached on the host named by WAYDROID_HOST, on the SSH port, with the pinned host key."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

FRONTEND = Path(__file__).resolve().parents[3]


class WaydroidTransportTests(unittest.TestCase):
    def test_the_ssh_config_targets_the_real_host_whatever_a_tunnel_would_have_used(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            bin_directory = root / "bin"
            bin_directory.mkdir()
            captured = root / "config"
            fake = bin_directory / "ssh"
            # The lease connection is the first ssh call; ending it right away stops the run before any device work.
            fake.write_text(f'#!/bin/sh\ncp "$2" "{captured}"\nexit 1\n')
            fake.chmod(0o755)
            known_hosts = "100.95.210.7 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample"
            env = {**os.environ, "PATH": f"{bin_directory}:{os.environ['PATH']}", "WAYDROID_HOST": "100.95.210.7",
                   "WAYDROID_SSH_KEY": "dedicated-key", "WAYDROID_KNOWN_HOSTS": known_hosts,
                   # Leftovers of the retired tunnel setup must change nothing.
                   "WAYDROID_SSH_PORT": "18034", "WAYDROID_HOST_KEY_ALIAS": "127.0.0.1"}
            work = root / "work"
            work.mkdir()
            subprocess.run([shutil.which("node"), str(FRONTEND / "tooling/ci/waydroid.mjs")], cwd=work, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
            config = captured.read_text().splitlines()
            self.assertIn("  HostName 100.95.210.7", config)
            self.assertIn("  StrictHostKeyChecking yes", config)
            self.assertFalse([line for line in config if line.strip().startswith(("Port", "HostKeyAlias"))], config)
            self.assertNotIn("127.0.0.1", "\n".join(config))
            self.assertNotIn("18034", "\n".join(config))


if __name__ == "__main__":
    unittest.main()
