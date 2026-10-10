"""CI policy regression tests. No production registry, credentials or deployment required."""
import contextlib
import copy
from datetime import datetime, timedelta, timezone
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import evidence
import gate
import plan
import policy


class PolicyTests(unittest.TestCase):
    def test_local_actions_invalidate_ci_evidence(self):
        self.assertTrue(policy.relevant(".github/actions/setup-java/action.yml"))

    def test_ci_runtime_inputs_are_part_of_identity(self):
        for name in ("infrastructure/ci/images/manifest.json", "infrastructure/ci/images/Dockerfile", "infrastructure/ci/runner/cache-isolation.patch"):
            self.assertTrue(policy.relevant(name), name)

    def test_shared_ci_lib_is_part_of_identity_but_its_docs_are_not(self):
        # backend/ci imports infrastructure/ci/lib: a change there must invalidate the backend evidence.
        for name in ("infrastructure/ci/lib/gitea.py", "infrastructure/ci/lib/__init__.py", "infrastructure/ci/lib/pin.py"):
            self.assertTrue(policy.relevant(name), name)
        self.assertFalse(policy.relevant("infrastructure/ci/lib/README.md"))
        self.assertFalse(policy.relevant("infrastructure/ci/README.md"))

    def test_only_explicit_documentation_is_ignored(self):
        for name in ("README.md", "backend/README.md", "backend/docs/a.md", "frontend/package.json",
                     "infrastructure/deployment/production/backend/bg.sh", ".github/workflows/cd-backend.yaml"):
            self.assertFalse(policy.relevant(name), name)
        for name in (".gitleaks.toml", ".gitleaksignore", "backend/src/main/resources/docs/help.md", "backend/pom.xml", "backend/src/test/a.kt",
                     "backend/ci/policy.py", "backend/new.config", "backend/ci/install-tool.sh", "backend/Dockerfile.dockerignore"):
            self.assertTrue(policy.relevant(name), name)

    def test_fingerprint_tracks_content_modes_and_deletions_not_commit_sha(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, stderr=subprocess.DEVNULL).decode().strip()
            git("init")
            git("config", "user.email", "ci-test@example.invalid")
            git("config", "user.name", "CI fixture")
            (root / "backend").mkdir()
            source = root / "backend/pom.xml"
            source.write_text("one")
            git("add", "."); git("commit", "-m", "source")
            first = policy.fingerprint(cwd=root)
            (root / "README.md").write_text("docs")
            git("add", "."); git("commit", "-m", "docs")
            self.assertEqual(first, policy.fingerprint(cwd=root))
            source.chmod(0o755)
            git("add", "."); git("commit", "-m", "executable")
            self.assertNotEqual(first, policy.fingerprint(cwd=root))
            source.write_text("two")
            git("add", "."); git("commit", "-m", "change")
            changed = policy.fingerprint(cwd=root)
            (root / "backend/new.cfg").write_text("new input")
            source.unlink()
            git("add", "."); git("commit", "-m", "delete")
            self.assertNotEqual(changed, policy.fingerprint(cwd=root))

    def test_branch_event_modes(self):
        base = {"EVENT": "pull_request", "REPOSITORY": "org/repo", "HEAD_REPOSITORY": "org/repo"}
        for head, target, mode in (("feat/a", "develop", "check"), ("develop", "release/a", "publish"),
                                   ("feat/a", "release/a", "publish"), ("release/a", "main", "promote"),
                                   ("hotfix/a", "main", "publish")):
            self.assertEqual(policy.event_mode({**base, "HEAD": head, "BASE": target}), mode)
        self.assertEqual(policy.event_mode({"EVENT": "workflow_dispatch", "REF": "refs/heads/release/a"}), "publish")
        self.assertEqual(policy.event_mode({"EVENT": "push", "REF": "refs/heads/release/a"}), "publish")
        with self.assertRaises(ValueError):
            policy.event_mode({"EVENT": "push", "REF": "refs/heads/develop"})
        for extra in ({"HEAD": "feat/a", "BASE": "main"},
                      {"HEAD": "hotfix/a", "BASE": "main", "HEAD_REPOSITORY": "fork/repo"},
                      {"HEAD": "develop", "BASE": "release/a", "HEAD_REPOSITORY": "fork/repo"}):
            with self.assertRaises(ValueError): policy.event_mode({**base, **extra})

    def test_release_inherits_only_unchanged_protected_develop_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True).strip()
            git("init", "-q")
            git("config", "user.email", "ci@example.invalid")
            git("config", "user.name", "CI fixture")
            (root / "backend").mkdir()
            (root / "backend/pom.xml").write_text("validated")
            git("add", "."); git("commit", "-qm", "validated develop")
            git("branch", "release/v1")
            (root / "backend/pom.xml").write_text("validated again")
            git("add", "."); git("commit", "-qm", "new validated develop")
            validated = git("rev-parse", "HEAD")
            git("update-ref", "refs/remotes/origin/develop", validated)
            common = {"SOURCE_SHA": validated, "REPOSITORY": "org/repo", "HEAD_REPOSITORY": "org/repo"}
            # Content decides: any same-repository source equal to a develop commit inherits.
            for event in (
                {"EVENT": "push", "REF": "refs/heads/release/v1"},
                {"EVENT": "workflow_dispatch", "REF": "refs/heads/release/v1"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "sync/develop-copy"},
            ):
                self.assertTrue(policy.inherits_develop_validation({**common, **event}, cwd=root))
            for event in (
                {"EVENT": "pull_request", "BASE": "main", "HEAD": "release/v1"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop", "HEAD_REPOSITORY": "fork/repo"},
                {"EVENT": "workflow_dispatch", "REF": "refs/heads/feat/a"},
            ):
                self.assertFalse(policy.inherits_develop_validation({**common, **event}, cwd=root))
            git("checkout", "-q", "release/v1")
            git("merge", "--no-ff", "-qm", "merge protected develop", validated)
            merged = git("rev-parse", "HEAD")
            self.assertTrue(policy.inherits_develop_validation(
                {**common, "SOURCE_SHA": merged, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ))
            # A sync branch merged back from release adds commits develop never sees; the tree still matches.
            git("checkout", "-q", "-b", "sync/back-merge", validated)
            git("merge", "--no-ff", "-qm", "merge release back", "release/v1")
            git("checkout", "-q", "release/v1")
            git("merge", "--no-ff", "-qm", "merge sync", "sync/back-merge")
            synced = git("rev-parse", "HEAD")
            self.assertTrue(policy.inherits_develop_validation(
                {**common, "SOURCE_SHA": synced, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ))
            self.assertEqual(policy.develop_source(
                {**common, "SOURCE_SHA": synced, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ), validated)
            (root / "backend/pom.xml").write_text("direct release change")
            git("add", "."); git("commit", "-qm", "direct release push")
            changed = git("rev-parse", "HEAD")
            for event in ({"EVENT": "push", "REF": "refs/heads/release/v1"},
                          {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "feat/a"}):
                self.assertFalse(policy.inherits_develop_validation({**common, "SOURCE_SHA": changed, **event}, cwd=root))


class GateTests(unittest.TestCase):
    def test_sync_gate_requires_verified_parent_and_skips_all_checks_and_release_steps(self):
        results = {name: {"result": "success" if name in ("plan", "branch-policy") else "skipped"}
                   for name in ("plan", "branch-policy", "secrets", "image", *policy.SOURCE_CHECKS)}
        with patch.object(gate, "require_sync") as verify:
            output = self.run_gate(results, "sync", "false", "false", "false")
            self.assertIn("release=false", output)
            self.assertIn("publish=false", output)
            verify.assert_called_once()
            for name in results:
                bad = copy.deepcopy(results)
                bad[name]["result"] = "failure"
                with self.assertRaises(ValueError):
                    self.run_gate(bad, "sync", "false", "false", "false")
        with patch.object(gate, "require_sync", side_effect=ValueError("changed or unvalidated")), self.assertRaises(ValueError):
            self.run_gate(results, "sync", "false", "false", "false")
        steps = {"gate": {"outcome": "success"}, "evidence": {"outcome": "skipped"}, "verification": {"outcome": "skipped"}}
        gate.verify_release_steps(steps, "sync", False)

    def test_required_failure_cancel_skip_missing_never_pass(self):
        for result in ("failure", "cancelled", "skipped", "", None):
            with self.subTest(result=result), self.assertRaises(ValueError):
                gate.verify({"image": {"result": result}}, {"image"})
        for results in ({}, {"image": {}}, {"image": {"result": "success"}, "extra": {}}):
            with self.assertRaises(ValueError): gate.verify(results, {"image"})

    def test_only_planned_non_applicable_jobs_may_skip(self):
        for result in ("skipped", ""):
            gate.verify({"build": {"result": result}}, (), {"build"})
        for result in ("failure", "cancelled", "success", None):
            with self.assertRaises(ValueError): gate.verify({"build": {"result": result}}, (), {"build"})

    def test_inherited_release_may_skip_source_and_secret_checks(self):
        skipped = (*policy.SOURCE_CHECKS, "secrets")
        results = {name: {"result": "success"} for name in ("plan", "branch-policy")}
        results.update({name: {"result": "skipped"} for name in skipped})
        gate.verify(results, ("plan", "branch-policy"), skipped)

    def run_gate(self, results, mode, checks, inherited, publish, command="validate-checks"):
        handle = tempfile.NamedTemporaryFile("w+", suffix=".out")
        self.addCleanup(handle.close)
        steps = {"gate": {"outcome": "success"}, "evidence": {"outcome": "success" if publish == "true" else "skipped"},
                 "verification": {"outcome": "success" if mode != "check" else "skipped"}}
        variables = {"MODE": mode, "CHECKS": checks, "INHERITED": inherited, "PUBLISH": publish,
                     "RESULTS": json.dumps(results), "GITHUB_OUTPUT": handle.name, "STEPS": json.dumps(steps)}
        with patch.dict(os.environ, variables), patch("sys.argv", ["gate.py", command]):
            gate.main()
        handle.seek(0)
        return handle.read()

    def test_tests_follow_the_source_and_the_image_follows_the_record(self):
        jobs = ("plan", "branch-policy", "secrets", "image", *policy.SOURCE_CHECKS)
        def results(*ran):
            return {name: {"result": "success" if name in ran else "skipped"} for name in jobs}
        tested = ("plan", "branch-policy", "secrets", *policy.SOURCE_CHECKS)
        cases = (
            # develop PR: source checks, no image.
            (results(*tested), ("check", "true", "false", "false"), "publish=false"),
            # develop -> release: inherited checks, one image built.
            (results("plan", "branch-policy", "image"), ("publish", "false", "true", "true"), "publish=true"),
            # feature -> release PR, direct push or cherry-pick: full checks and one image.
            (results(*tested, "image"), ("publish", "true", "false", "true"), "publish=true"),
            # A fresh verified record: nothing is rebuilt or retested.
            (results("plan", "branch-policy", "secrets"), ("publish", "false", "false", "false"), "publish=false"),
            (results("plan", "branch-policy"), ("publish", "false", "true", "false"), "publish=false"),
        )
        for jobs_result, plan_values, output in cases:
            with self.subTest(plan=plan_values):
                self.assertIn(output, self.run_gate(jobs_result, *plan_values))
                self.run_gate(jobs_result, *plan_values, command="finish")
                for name in jobs_result:
                    for outcome in ("failure", "cancelled", "success" if jobs_result[name]["result"] == "skipped" else "skipped"):
                        bad = copy.deepcopy(jobs_result); bad[name]["result"] = outcome
                        with self.assertRaises(ValueError): self.run_gate(bad, *plan_values)
        # A missing publication decision never defaults to success.
        for plan_values in (("check", "true", "false", "true"), ("promote", "false", "false", "true"),
                            ("publish", "true", "true", "true"), ("publish", "true", "false", "")):
            with self.subTest(invalid=plan_values), self.assertRaises(ValueError):
                self.run_gate(results(*tested, "image"), *plan_values)

    def test_hotfix_gate_waits_for_image_and_ready(self):
        for mode, checks in (("check", True), ("check", False), ("publish", True), ("publish", False), ("promote", False)):
            results = {key: {"outcome": "success" if needed else "skipped"} for key, needed in (
                ("gate", True), ("evidence", mode == "publish" and checks), ("verification", mode != "check"))}
            gate.verify_release_steps(results, mode, checks)
            for name in results:
                for outcome in ("failure", "cancelled", None):
                    bad = copy.deepcopy(results); bad[name]["outcome"] = outcome
                    with self.assertRaises(ValueError): gate.verify_release_steps(bad, mode, checks)
                bad = copy.deepcopy(results); del bad[name]
                with self.assertRaises(ValueError): gate.verify_release_steps(bad, mode, checks)


class PlanTests(unittest.TestCase):
    def test_unchanged_successful_release_push_never_checks_builds_or_consults_packages(self):
        with patch.object(plan, "validated_parent", return_value="a" * 40), \
             patch.object(plan, "fingerprint") as fingerprint, patch.object(evidence, "find_record") as find, \
             patch.object(plan.outputs, "write") as result:
            plan.main()
        self.assertEqual((result.call_args.kwargs["mode"], result.call_args.kwargs["checks"],
                          result.call_args.kwargs["publish"]), ("sync", "false", "false"))
        fingerprint.assert_not_called()
        find.assert_not_called()

    def execute(self, env, found=None, unavailable=False, inherited=""):
        base = {"REPOSITORY": "org/repo", "HEAD_REPOSITORY": "org/repo"}
        with patch.dict(os.environ, {**base, **env}), patch.object(plan, "fingerprint", return_value="a" * 64), \
             patch.object(plan, "develop_source", return_value=inherited or ""), \
             patch.object(evidence, "find_record", return_value=found), patch.object(plan.outputs, "write") as result, \
             patch.object(evidence, "verify_image", side_effect=ValueError("missing image") if unavailable else None):
            plan.main()
            return result.call_args.kwargs

    def test_docs_after_failed_code_still_require_full_release_ci(self):
        # No proof for the current fingerprint, irrespective of the immediately preceding diff.
        result = self.execute({"EVENT": "push", "REF": "refs/heads/release/a"})
        self.assertEqual(result["checks"], "true")

    def test_release_and_hotfix_reuse_only_verified_image(self):
        proof = ("version/record.json", {"image": "repo@sha256:" + "b" * 64})
        for env in ({"EVENT": "push", "REF": "refs/heads/release/a"},
                    {"EVENT": "pull_request", "BASE": "main", "HEAD": "hotfix/a"}):
            self.assertEqual(self.execute(env, proof)["checks"], "false")
            self.assertEqual(self.execute(env, proof, unavailable=True)["checks"], "true")

    def test_release_promotion_without_proof_is_blocked(self):
        with self.assertRaises(ValueError):
            self.execute({"EVENT": "pull_request", "BASE": "main", "HEAD": "release/a"})

    def test_manual_release_refresh_does_not_reuse(self):
        self.assertEqual(self.execute({"EVENT": "workflow_dispatch", "REF": "refs/heads/release/a"})["checks"], "true")

    def test_develop_derived_release_events_skip_redundant_checks_but_publish_an_image(self):
        proof = ("version/record.json", {"image": "repo@sha256:" + "b" * 64})
        for env in (
            {"EVENT": "push", "REF": "refs/heads/release/a"},
            {"EVENT": "pull_request", "BASE": "release/a", "HEAD": "develop"},
        ):
            result = self.execute(env, inherited="d" * 40)
            self.assertEqual((result["mode"], result["checks"], result["inherited"], result["publish"]),
                             ("publish", "false", "true", "true"))
            self.assertEqual((result["inherited_from"], result["proof"], result["image"]), ("d" * 40, "", ""))
            # The merge push reuses the image its pull request already published.
            reused = self.execute(env, proof, inherited="d" * 40)
            self.assertEqual((reused["checks"], reused["publish"], reused["image"]),
                             ("false", "false", proof[1]["image"]))
            stale = self.execute(env, proof, unavailable=True, inherited="d" * 40)
            self.assertEqual((stale["checks"], stale["publish"]), ("false", "true"))

    def test_other_sources_into_release_run_full_checks_and_build_once(self):
        proof = ("version/record.json", {"image": "repo@sha256:" + "b" * 64})
        for env in ({"EVENT": "pull_request", "BASE": "release/a", "HEAD": "feat/a"},
                    {"EVENT": "push", "REF": "refs/heads/release/a"},
                    {"EVENT": "workflow_dispatch", "REF": "refs/heads/release/a"}):
            with self.subTest(env=env):
                result = self.execute(env)
                self.assertEqual((result["mode"], result["checks"], result["inherited"], result["publish"]),
                                 ("publish", "true", "false", "true"))
        # A fresh verified record of the same input is reused: no build, no repeated checks.
        reused = self.execute({"EVENT": "pull_request", "BASE": "release/a", "HEAD": "feat/a"}, proof)
        self.assertEqual((reused["checks"], reused["publish"], reused["proof"]), ("false", "false", proof[0]))
        # A manual release run always rebuilds and never consults records.
        manual = self.execute({"EVENT": "workflow_dispatch", "REF": "refs/heads/release/a"}, proof)
        self.assertEqual((manual["checks"], manual["publish"], manual["proof"]), ("true", "true", ""))

    def test_full_release_publication_builds_alongside_its_own_checks(self):
        result = self.execute({"EVENT": "workflow_dispatch", "REF": "refs/heads/release/a"})
        self.assertEqual((result["publish"], result["inherited"], result["inherited_from"]), ("true", "false", ""))
        self.assertEqual(self.execute({"EVENT": "pull_request", "BASE": "develop", "HEAD": "x"})["publish"], "false")


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, REPOSITORY="org/repo", IMAGE_REPOSITORY="registry/repo",
                              SOURCE_SHA="a" * 40, RUN_URL="https://gitea.invalid/org/repo/actions/runs/1", GITHUB_RUN_ID="1")
        self.env.start(); self.addCleanup(self.env.stop)
        self.sbom = b'{"bomFormat":"CycloneDX","components":[{"name":"backend"}]}'
        self.identity = "f" * 64
        self.record = {"schema": 1, "repository": "org/repo", "fingerprint": self.identity,
                       "source_sha": "a" * 40, "validated_at": datetime.now(timezone.utc).isoformat(),
                       "run_url": "https://gitea.invalid/run/1", "image": "registry/repo@sha256:" + "d" * 64,
                       "jar_sha256": "c" * 64, "sbom_sha256": hashlib.sha256(self.sbom).hexdigest(),
                       "checks": {key: "success" for key in set(policy.SOURCE_CHECKS) | {"branch-policy", "secrets", "image-cve", "sbom"}}}

    def test_receipt_identity_expiry_and_check_inventory(self):
        evidence.validate_record(self.record, self.identity)
        invalid = [("fingerprint", "wrong"), ("repository", "another/repo"), ("checks", {}),
                   ("image", "registry/repo:mutable"), ("jar_sha256", ""), ("schema", 0),
                   ("validated_at", (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()),
                   ("validated_at", (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat())]
        for field, value in invalid:
            with self.subTest(field=field), self.assertRaises(ValueError):
                evidence.validate_record({**self.record, field: value}, self.identity)

    def test_inherited_receipt_names_the_develop_commit_and_only_inherited_checks(self):
        inherited = {**self.record, "inherited_from": "e" * 40,
                     "checks": {**self.record["checks"], **{key: "inherited" for key in evidence.INHERITED_CHECKS}}}
        evidence.validate_record(inherited, self.identity)
        for broken in ({**inherited, "inherited_from": "x"},
                       {**inherited, "checks": {**inherited["checks"], "image-cve": "inherited"}},
                       {**inherited, "checks": self.record["checks"]},
                       {**self.record, "checks": inherited["checks"]}):
            with self.assertRaises(ValueError): evidence.validate_record(broken, self.identity)

    def test_find_record_reports_why_present_records_were_refused(self):
        rejected = []
        old = {**self.record, "validated_at": (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()}
        with patch.object(evidence, "_package_files", return_value=["record-1.json"]), \
             patch.object(evidence, "_package_file", return_value=json.dumps(old).encode()):
            self.assertIsNone(evidence.find_record(self.identity, rejected))
        self.assertTrue(rejected and "expired" in rejected[0])

    def test_sbom_must_exist_and_match_receipt(self):
        def get(version, name, data=None):
            return json.dumps(self.record).encode() if name == "record.json" else self.sbom
        with patch.object(evidence, "_package_file", side_effect=get):
            evidence.load_record("version/record.json", self.identity)
            self.sbom = b"tampered"
            with self.assertRaises(ValueError): evidence.load_record("version/record.json", self.identity)

    def test_image_check_reaches_the_plain_http_registry(self):
        env = {"REGISTRY": "registry", "REGISTRY_USER": "user", "REGISTRY_TOKEN": "token"}
        with patch.dict(os.environ, env), patch.object(evidence.shared.subprocess, "run") as run:
            evidence.verify_image(self.record["image"])
        self.assertIn(["docker", "manifest", "inspect", "--insecure", self.record["image"]], [call.args[0] for call in run.call_args_list])

    def test_real_http_append_only_publication(self):
        store, writes = {}, []
        class Registry(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self):
                if self.path.startswith("/api/v1/packages/"):
                    prefix = self.path.replace("/api/v1/packages/", "/api/packages/").removesuffix("files")
                    payload = json.dumps([{"name": key[len(prefix):]} for key in store if key.startswith(prefix)]).encode()
                elif self.path in store: payload = store[self.path]
                else: self.send_error(404); return
                self.send_response(200); self.end_headers(); self.wfile.write(payload)
            def do_PUT(self):
                if self.path in store: self.send_error(409); return
                store[self.path] = self.rfile.read(int(self.headers["Content-Length"]))
                writes.append(self.path)
                self.send_response(201); self.end_headers()
        server = ThreadingHTTPServer(("127.0.0.1", 0), Registry)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,
                EVIDENCE_URL=f"http://127.0.0.1:{server.server_port}/api/packages/org/generic/backend-ci",
                REGISTRY_USER="fixture", REGISTRY_TOKEN="fixture"):
            previous = os.getcwd(); os.chdir(tmp)
            self.addCleanup(os.chdir, previous)
            reports = Path("backend/target/ci-reports"); reports.mkdir(parents=True)
            (reports / "jar-sha256.txt").write_text("c" * 64 + "\n")
            (reports / "sbom.cdx.json").write_bytes(self.sbom)
            (reports / "image-cve.json").write_text('{"Results":[{"Target":"backend.jar"}]}')
            (reports / "image-ref.txt").write_text(self.record["image"])
            results = {key: {"result": "success"} for key in set(policy.SOURCE_CHECKS) | {"plan", "branch-policy", "secrets", "image"}}
            first, record = evidence.publish_record(self.identity, results)
            self.assertEqual(record["jar_sha256"], "c" * 64)
            self.assertIn("sbom-", writes[0]); self.assertIn("record-", writes[1])
            second, refreshed = evidence.publish_record(self.identity, results)
            self.assertNotEqual(first, second)
            self.assertEqual(evidence.find_record(self.identity)[0], second)
            light = {**{key: {"result": "skipped"} for key in evidence.INHERITED_CHECKS},
                     **{key: {"result": "success"} for key in ("plan", "branch-policy", "image")}}
            proof, inherited = evidence.publish_record(self.identity, light, "e" * 40)
            self.assertEqual(inherited["checks"]["build"], "inherited")
            self.assertEqual(evidence.find_record(self.identity)[1]["inherited_from"], "e" * 40)
            with self.assertRaises(ValueError): evidence.publish_record(self.identity, results, "e" * 40)
            with self.assertRaises(ValueError): evidence.publish_record(self.identity, light)
            before = len(writes)
            for name in ("build", "image"):
                broken = copy.deepcopy(results); broken[name]["result"] = "skipped"
                with self.assertRaises(ValueError): evidence.publish_record(self.identity, broken)
            without_image = {name: value for name, value in results.items() if name != "image"}
            with self.assertRaises(ValueError): evidence.publish_record(self.identity, without_image)
            self.assertEqual(before, len(writes))
            os.chdir(previous)


if __name__ == "__main__":
    # Keep logs concise while unittest prints actual failures.
    with contextlib.redirect_stdout(io.StringIO()):
        unittest.main()
