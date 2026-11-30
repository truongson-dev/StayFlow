"""Fast failure-path checks; the real Docker regression is explicitly opt-in."""
import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "console_asset_check", Path(__file__).resolve().parents[1] / "console_asset_check.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class ConsoleAssetCheckTests(unittest.TestCase):
    def exercise(self, *, readable=True, response=b"asset", runtime_uid=b"101\n", http_error=False,
                 missing_file_page=False):
        calls = []
        path = checker.ROOT + "/space name.png"

        def docker(*args):
            calls.append(args)
            if args[0] == "run":
                return b"owned-container\n"
            if args[0] == "rm":
                return b"owned-container\n"
            if args[:2] == ("image", "inspect"):
                return b"sha256:fixture\n"
            if args[-2:] == ("id", "-u"):
                return b"101\n" if "--user" in args else runtime_uid
            if "-p" in args:
                return b"/console\n"
            if "find" in args:
                if "--user" in args and not readable:
                    return b""
                return ((path if "f" in args else checker.ROOT) + "\n").encode()
            if "cat" in args:
                return b"asset"
            if args[-1].endswith("/login"):
                return b"ok\n"
            if args[-1].endswith("/missing-static-file.svg"):
                if missing_file_page:
                    return b"200\n"
                return b"404\n"
            if "wget" in args:
                if http_error:
                    raise subprocess.CalledProcessError(8, ["docker"])
                self.assertEqual(args[-1], "http://127.0.0.1:3000/console/space%20name.png")
                return response
            self.fail(f"Unexpected Docker invocation: {args}")

        with patch.object(checker, "docker", side_effect=docker):
            try:
                return checker.probe("fixture-image")
            finally:
                self.assertEqual(calls[-1], ("rm", "--force", "owned-container"))

    def test_real_response_contract_records_worker_and_bytes(self):
        result = self.exercise()
        self.assertEqual(result["workerUid"], 101)
        self.assertEqual(result["files"], 1)
        self.assertTrue(result["allOriginHttpBytesMatch"])

    def test_http_200_spa_fallback_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, "differs"):
            self.exercise(response=b"<html>SPA fallback</html>")

    def test_page_for_a_missing_file_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, "missing static file"):
            self.exercise(missing_file_page=True)

    def test_root_worker_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, "worker identity"):
            self.exercise(runtime_uid=b"0\n")

    def test_unreadable_asset_fails_and_cleans_owned_container(self):
        with self.assertRaisesRegex(RuntimeError, "inaccessible"):
            self.exercise(readable=False)

    def test_http_failure_fails_and_cleans_owned_container(self):
        with self.assertRaises(subprocess.CalledProcessError):
            self.exercise(http_error=True)


if __name__ == "__main__":
    unittest.main()
