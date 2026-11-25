"""The scripts CI Deployment runs: exit codes and annotations against a throwaway repository tree."""
import ast
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

CHECKS = Path(__file__).resolve().parents[1]
ENV = {key: value for key, value in os.environ.items() if key in ("PATH", "HOME", "LANG")}
ZEROS = "0" * 40


def run(command, cwd, **extra):
    return subprocess.run(command, cwd=cwd, env={**ENV, **extra}, text=True, capture_output=True)


class TreeTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.deployment = self.root / "infrastructure/deployment"
        (self.deployment / "production/backend").mkdir(parents=True)

    def write(self, relative, text, mode=0o644):
        path = self.deployment / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        path.chmod(mode)
        return path

    def check(self, script):
        command = ["python3", "-B"] if script.endswith(".py") else ["bash"]
        return run([*command, str(CHECKS / script)], self.root)


class ShellChecksTests(TreeTests):
    def test_shell_syntax_flags_only_the_broken_script(self):
        self.write("production/good.sh", "#!/usr/bin/env bash\necho ok\n", 0o755)
        self.assertEqual(self.check("shell-syntax.sh").returncode, 0)
        self.write("production/bad.sh", "#!/usr/bin/env bash\nif then\n", 0o755)
        result = self.check("shell-syntax.sh")
        self.assertEqual(result.returncode, 1)
        self.assertIn("::error file=infrastructure/deployment/production/bad.sh::lỗi cú pháp", result.stdout)
        self.assertNotIn("good.sh", result.stdout)

    def test_executable_bit_is_required_for_every_script_but_lib(self):
        self.write("production/backend/lib.sh", "echo lib\n")
        self.write("production/run.sh", "echo run\n", 0o755)
        self.assertEqual(self.check("exec-bits.sh").returncode, 0)
        self.write("production/lost.sh", "echo lost\n")
        result = self.check("exec-bits.sh")
        self.assertEqual(result.returncode, 1)
        self.assertIn("::error file=infrastructure/deployment/production/lost.sh::thiếu bit thực thi (chmod +x)", result.stdout)
        self.assertNotIn("lib.sh", result.stdout)

    def test_lib_sh_must_not_be_executable(self):
        lib = self.write("production/backend/lib.sh", "echo lib\n")
        self.write("production/run.sh", "echo run\n", 0o755)
        self.assertEqual(self.check("lib-not-executable.sh").returncode, 0)
        lib.chmod(0o755)
        result = self.check("lib-not-executable.sh")
        self.assertEqual(result.returncode, 1)
        self.assertIn("::error file=infrastructure/deployment/production/backend/lib.sh::lib.sh không được có bit thực thi", result.stdout)
        self.assertNotIn("run.sh", result.stdout)


class YamlSyntaxTests(TreeTests):
    def test_broken_compose_file_fails_and_is_named(self):
        self.write("production/ok.yml", "services:\n  a:\n    image: x\n")
        self.assertEqual(self.check("yaml-syntax.py").returncode, 0)
        self.write("staging/broken.yml", "services:\n  a: [unclosed\n")
        result = self.check("yaml-syntax.py")
        self.assertEqual(result.returncode, 1)
        self.assertIn("::error file=infrastructure/deployment/staging/broken.yml::YAML hỏng:", result.stdout)
        self.assertNotIn("ok.yml", result.stdout)

    def test_env_placeholders_that_compose_would_reject_are_valid_yaml(self):
        self.write("production/env.yml", "services:\n  a:\n    image: ${IMAGE:?IMAGE missing}\n")
        self.assertEqual(self.check("yaml-syntax.py").returncode, 0)


class StagingTestsGateTests(unittest.TestCase):
    """The staging suite is planted as a failing test: exit 0 means it was skipped, non-zero means it ran."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for relative, text in {
            "infrastructure/deployment/staging/tests/test_planted.py":
                "import unittest\n\nclass Planted(unittest.TestCase):\n    def test_runs(self):\n        self.fail('staging suite ran')\n",
            ".github/workflows/staging.yaml": "name: Staging\n",
            "elsewhere.txt": "0\n",
        }.items():
            path = self.root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        self.git("init", "-q")
        self.base = self.commit("base")

    def git(self, *args):
        result = run(["git", "-c", "user.name=ci", "-c", "user.email=ci@example.test", *args], self.root)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)
        return self.git("rev-parse", "HEAD")

    def gate(self, base):
        head = self.git("rev-parse", "HEAD")
        return run(["bash", str(CHECKS / "staging-tests.sh")], self.root, BASE_SHA=base, SOURCE_SHA=head)

    def test_unchanged_staging_skips_the_suite(self):
        (self.root / "elsewhere.txt").write_text("1\n")
        self.commit("other")
        result = self.gate(self.base)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(f"unchanged since {self.base}: staging tests not needed", result.stdout)

    def test_a_staging_script_change_runs_the_suite(self):
        (self.root / "infrastructure/deployment/staging/deploy.sh").write_text("echo\n")
        self.commit("staging")
        self.assertNotEqual(self.gate(self.base).returncode, 0)

    def test_the_staging_workflow_change_runs_the_suite(self):
        (self.root / ".github/workflows/staging.yaml").write_text("name: Staging 2\n")
        self.commit("workflow")
        self.assertNotEqual(self.gate(self.base).returncode, 0)

    def test_an_unknown_base_runs_the_suite(self):
        for base in (ZEROS, "f" * 40, "", "not-a-sha"):
            with self.subTest(base=base):
                self.assertNotEqual(self.gate(base).returncode, 0)


class InheritedValidationTests(unittest.TestCase):
    def test_a_plain_develop_pull_request_inherits_nothing(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "output"
            result = run(["python3", "-B", str(CHECKS / "inherited-validation.py")], CHECKS.parents[2],
                         GITHUB_OUTPUT=str(output), EVENT="pull_request", BASE="develop", HEAD="feature/x",
                         REF="refs/pull/1/merge", REPOSITORY="owner/repo", HEAD_REPOSITORY="owner/repo")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(output.read_text(), "inherited=false\n")
            self.assertIn("Existing validation inherited: False", result.stdout)

    def test_event_list_is_the_backend_lane_s(self):
        # The release-ref events whose content may come from develop are decided by the backend lane; this script only repeats them.
        call = next(node for node in ast.walk(ast.parse((CHECKS / "inherited-validation.py").read_text()))
                    if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "inherits_develop_validation")
        backend = ast.parse((CHECKS.parents[2] / "backend/ci/policy.py").read_text())
        events = next(node.value for node in backend.body if isinstance(node, ast.Assign) and node.targets[0].id == "EVENTS")
        self.assertEqual(ast.literal_eval(call.args[1]), ast.literal_eval(events))


if __name__ == "__main__":
    unittest.main()
