"""Exercise real planners and gate CLIs with Git and a local read-only Actions API fixture."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[2]


class ReleaseSyncPipelineTests(unittest.TestCase):
    def test_unchanged_push_skips_every_lane_and_changed_merge_cannot_get_green_gates(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for folder in ("backend/ci", "frontend/tooling/ci", "infrastructure/ci/lib"):
                shutil.copytree(ROOT / folder, root / folder, ignore=shutil.ignore_patterns("__pycache__"))

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True, stderr=subprocess.DEVNULL).strip()

            git("init", "-q", "-b", "main")
            git("config", "user.email", "ci@example.invalid")
            git("config", "user.name", "CI fixture")
            git("add", ".")
            git("commit", "-qm", "base")
            git("checkout", "-qb", "release/v1")
            (root / "code").write_text("validated release")
            git("add", ".")
            git("commit", "-qm", "release")
            parent = git("rev-parse", "HEAD")
            git("checkout", "-q", "main")
            git("commit", "--allow-empty", "-qm", "main advanced")
            git("checkout", "-q", "release/v1")
            git("merge", "--no-ff", "-qm", "sync main", "main")
            source = git("rev-parse", "HEAD")
            runs = [{"id": number, "head_sha": parent, "repository": {"full_name": "owner/repo"},
                     "path": workflow + "@refs/heads/release/v1", "event": "push",
                     "status": "completed", "conclusion": "success"}
                    for number, workflow in enumerate(("ci-backend.yaml", "ci-frontend.yaml"), 1)]
            requests = []

            class Handler(BaseHTTPRequestHandler):
                def log_message(self, *args):
                    pass

                def do_GET(self):
                    parsed = urlsplit(self.path)
                    valid = (parsed.path == "/api/v1/repos/owner/repo/actions/runs"
                             and parse_qs(parsed.query) == {"head_sha": [parent], "limit": ["100"]}
                             and self.headers.get("Authorization") == "token fixture-job-token")
                    requests.append(valid)
                    self.send_response(200 if valid else 400)
                    self.end_headers()
                    self.wfile.write(json.dumps({"workflow_runs": runs}).encode())

            server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v1", "BASE_SHA": parent,
                       "SOURCE_SHA": source, "REPOSITORY": "owner/repo", "CI_REPOSITORY": "owner/repo",
                       "CI_API_URL": f"http://127.0.0.1:{server.server_port}/api/v1",
                       "CI_ACTIONS_TOKEN": "fixture-job-token", "PYTHONDONTWRITEBYTECODE": "1",
                       "MODE": "sync", "CHECKS": "false", "INHERITED": "false", "PUBLISH": "false", "APPS": "[]"}
                # No real package endpoints/credentials from the caller may reach this fixture.
                for key in ("REGISTRY_USER", "REGISTRY_TOKEN", "EVIDENCE_URL", "FE_EVIDENCE_URL"):
                    env.pop(key, None)

                def run(path, *args, extra=None, success=True):
                    output = root / "outputs"
                    output.write_text("")
                    result = subprocess.run([sys.executable, "-B", str(root / path), *args], cwd=root,
                                            env={**env, "GITHUB_OUTPUT": str(output), **(extra or {})},
                                            capture_output=True, text=True, timeout=15)
                    self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
                    return dict(line.split("=", 1) for line in output.read_text().splitlines())

                backend = run("backend/ci/plan.py")
                self.assertEqual((backend["mode"], backend["checks"], backend["publish"]), ("sync", "false", "false"))
                frontend = run("frontend/tooling/ci/plan.py")
                self.assertEqual((frontend["mode"], frontend["checks"], frontend["apps"]), ("sync", "false", "[]"))
                builds = run("frontend/tooling/ci/release/artifacts.py", "plan")
                idle = {"release_build": False, "build_web": [], "build_ipa": False, "build_aab": False}
                self.assertEqual(json.loads(builds["builds"]), idle)
                self.assertEqual(json.loads(builds["fingerprints"]), {})
                backend_jobs = {name: {"result": "success" if name in ("plan", "branch-policy") else "skipped"}
                                for name in ("plan", "branch-policy", "secrets", "build", "format-lint", "sast", "dependencies", "image")}
                frontend_jobs = {name: {"result": "success" if name == "plan" else "skipped"}
                                 for name in ("plan", "secrets", "checks", "e2e", "ios", "sast", "cve",
                                              "build-web", "build-ipa", "build-aab", "release-manifest")}
                steps = json.dumps({name: {"outcome": "success" if name == "gate" else "skipped"}
                                    for name in ("gate", "evidence", "verification")})
                be_env = {"RESULTS": json.dumps(backend_jobs), "STEPS": steps}
                fe_env = {"RESULTS": json.dumps(frontend_jobs), "STEPS": steps, "BUILDS": builds["builds"]}
                self.assertEqual(run("backend/ci/gate.py", "validate-checks", extra=be_env)["release"], "false")
                run("backend/ci/gate.py", "finish", extra=be_env)
                self.assertEqual(run("frontend/tooling/ci/gate.py", "checks", extra=fe_env)["release"], "false")
                run("frontend/tooling/ci/gate.py", "finish", extra=fe_env)
                self.assertEqual(len(requests), 7)
                self.assertTrue(all(requests))
                # Resolve the same two-parent merge with a changed file: even a forged sync plan fails.
                (root / "code").write_text("unvalidated merge resolution")
                git("add", "code")
                changed = git("commit-tree", git("write-tree"), "-p", parent, "-p", "main", "-m", "changed merge")
                git("reset", "--hard", changed)
                env["SOURCE_SHA"] = changed
                run("backend/ci/gate.py", "validate-checks", extra=be_env, success=False)
                run("frontend/tooling/ci/gate.py", "checks", extra=fe_env, success=False)
                run("frontend/tooling/ci/release/artifacts.py", "plan", success=False)
                self.assertEqual(len(requests), 7, "Changed trees must be rejected before any remote proof lookup")
            finally:
                server.shutdown()
                server.server_close()
                thread.join()


if __name__ == "__main__":
    unittest.main()
