"""Exercise the frontend compile fallback without invoking Maven or a remote producer."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "backend.sh"


class BackendFallbackTest(unittest.TestCase):
    def run_fallback(self, consumer_code, reuse=True, remote=False):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            script = root / "frontend/tooling/ci/backend.sh"
            script.parent.mkdir(parents=True)
            shutil.copy2(SCRIPT, script)
            (root / "backend").mkdir()
            tools = root / "tools"
            tools.mkdir()
            files = {
                tools / "python3": '#!/bin/sh\nexit "$CONSUMER_CODE"\n',
                tools / "unzip": '#!/bin/sh\nexit 0\n',
                root / "backend/mvnw": '#!/bin/sh\nprintf "compile:%s\\n" "$MAVEN_OPTS"\nprintf "arg:%s\\n" "$@"\n',
            }
            for path, text in files.items():
                path.write_text(text)
                path.chmod(0o755)
            return subprocess.run(
                ["bash", str(script)], capture_output=True, text=True,
                env={**{k: v for k, v in os.environ.items() if k != "FE_REMOTE_CACHE"},
                     "PATH": str(tools) + os.pathsep + os.environ["PATH"],
                     "CI_BACKEND_REUSE": str(reuse).lower(), "CONSUMER_CODE": str(consumer_code),
                     **({"FE_REMOTE_CACHE": "/worker/cache"} if remote else {})},
            )

    def test_skipped_producer_compiles_with_backend_heap_and_cpu_budget(self):
        result = self.run_fallback(10)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("compile:-Xmx2g -XX:ActiveProcessorCount=2", result.stdout)
        self.assertIn("arg:-Dmaven.test.skip=true", result.stdout)
        self.assertIn("arg:package", result.stdout)

    def test_verified_producer_does_not_compile(self):
        result = self.run_fallback(0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("compile:", result.stdout)

    def test_failed_producer_does_not_hide_failure_with_fallback(self):
        result = self.run_fallback(1)
        self.assertEqual(result.returncode, 1)
        self.assertNotIn("compile:", result.stdout)

    def test_standalone_build_uses_same_budget(self):
        result = self.run_fallback(1, reuse=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("compile:-Xmx2g -XX:ActiveProcessorCount=2", result.stdout)

    def test_test_server_lease_compiles_with_generous_heap_and_cores(self):
        """PR #289: the fixture build ran out of heap on the 32-core test server at srv limits."""
        for reuse, code in ((True, 10), (False, 1)):
            with self.subTest(reuse=reuse):
                result = self.run_fallback(code, reuse=reuse, remote=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("compile:-Xmx6g -XX:ActiveProcessorCount=16", result.stdout)


class AndroidJvmTestBudgetTest(unittest.TestCase):
    """Robolectric Gradle: 8 workers and 6 GB on the test-server lease, srv keeps 4 workers."""
    MOBILE = Path(__file__).resolve().parents[1] / "mobile.sh"

    def gradle_args(self, workers):
        with tempfile.TemporaryDirectory() as directory:
            android = Path(directory) / "app/mobile/android"
            android.mkdir(parents=True)
            gradlew = android / "gradlew"
            gradlew.write_text('#!/bin/sh\nprintf "arg:%s\\n" "$@"\n')
            gradlew.chmod(0o755)
            env = {k: v for k, v in os.environ.items() if k != "CI_ANDROID_WORKERS"}
            if workers:
                env["CI_ANDROID_WORKERS"] = workers
            # The report helper is absent here; only the Gradle invocation is under test.
            return subprocess.run(["bash", str(self.MOBILE), "test"], cwd=directory, env=env,
                                  capture_output=True, text=True).stdout

    def test_worker_profiles(self):
        remote = self.gradle_args("8")
        self.assertIn("arg:--max-workers=8", remote)
        self.assertIn("arg:-Dorg.gradle.jvmargs=-Xmx6144m -XX:MaxMetaspaceSize=1024m -XX:ActiveProcessorCount=8", remote)
        for value in (None, "4", "16"):
            with self.subTest(workers=value):
                local = self.gradle_args(value)
                self.assertIn("arg:--max-workers=4", local)
                self.assertIn("arg:-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=768m -XX:ActiveProcessorCount=4", local)
