"""ADB authorization regression without a device, root privileges or host mutations."""
import importlib.util
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("waydroid_lease", ROOT / "infrastructure/ci/waydroid/lease.py")
lease = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lease)


class AdbKeyTests(unittest.TestCase):
    def test_missing_empty_or_absent_key_is_written_with_android_owner_and_mode(self):
        for existing in (None, "", "other-key\n", "other-key-without-newline"):
            with self.subTest(existing=existing), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                home = root / "android"
                home.mkdir()
                (home / "adbkey.pub").write_text("dedicated-key\n")
                authorized = root / "user-data/waydroid/data/misc/adb/adb_keys"
                authorized.parent.mkdir(parents=True)
                if existing is not None:
                    authorized.write_text(existing)
                    authorized.chmod(0o600)
                with patch.object(lease, "ROOT", root), patch.object(lease.os, "chown") as chown:
                    lease.authorize_adb_key(home)
                    chown.assert_called_once_with(authorized, 1000, 2000)
                self.assertEqual(authorized.read_text().splitlines(), (existing or "").splitlines() + ["dedicated-key"])
                self.assertEqual(stat.S_IMODE(authorized.stat().st_mode), 0o640)
                original = authorized.read_bytes()
                with patch.object(lease, "ROOT", root), patch.object(lease.os, "chown") as chown:
                    lease.authorize_adb_key(home)
                    chown.assert_not_called()
                self.assertEqual(authorized.read_bytes(), original)

    def test_existing_authorized_keys_are_not_rewritten(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home = root / "android"
            home.mkdir()
            (home / "adbkey.pub").write_text("dedicated-key\n")
            authorized = root / "user-data/waydroid/data/misc/adb/adb_keys"
            authorized.parent.mkdir(parents=True)
            original = b"other-key\ndedicated-key\nlast-key"
            authorized.write_bytes(original)
            with patch.object(lease, "ROOT", root), patch.object(lease.os, "chown") as chown:
                lease.authorize_adb_key(home)
                chown.assert_not_called()
            self.assertEqual(authorized.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
