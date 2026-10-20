"""Policy, graph, gate and evidence regressions. No real registry or production writes."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import evidence
from gate import validate, validate_builds, verify_release_steps
from plan import select
from impact import full_selection
from policy import APPS, affected, fingerprint, inherits_develop_validation, mode, relevant


class PolicyTests(unittest.TestCase):
    def test_unchanged_successful_release_push_selects_no_checks(self):
        with patch("plan.validated_parent", return_value="a" * 40):
            result = select({"SOURCE_SHA": "b" * 40})
        self.assertEqual((result["mode"], result["checks"], result["apps"], result["inherited"]),
                         ("sync", False, [], False))

    def test_live_and_dev_runtime_jar_matches_backend_project_version(self):
        root = Path(__file__).resolve().parents[4]
        project = ET.parse(root / "backend/pom.xml").getroot()
        namespace = {"maven": "http://maven.apache.org/POM/4.0.0"}
        artifact = project.findtext("maven:artifactId", namespaces=namespace)
        version = project.findtext("maven:version", namespaces=namespace)
        self.assertTrue(artifact)
        self.assertTrue(version)
        expected = f"target/{artifact}-{version}.jar"
        for path in ("frontend/tooling/verification/run-headless-live.mjs", "backend/Dockerfile.dev"):
            with self.subTest(path=path):
                references = re.findall(r"target/[\w.-]+\.jar", (root / path).read_text())
                self.assertEqual(references, [expected])

    def test_local_actions_invalidate_ci_evidence(self):
        self.assertTrue(relevant(".github/actions/setup-java/action.yml"))

    def test_ci_runtime_inputs_are_part_of_identity(self):
        for name in ("infrastructure/ci/images/manifest.json", "infrastructure/ci/images/Dockerfile", "infrastructure/ci/runner/cache-isolation.patch", "infrastructure/ci/waydroid/lease.py"):
            self.assertTrue(relevant(name), name)

    def test_shared_ci_lib_runs_every_frontend_lane_but_its_docs_do_not(self):
        # frontend/tooling/ci imports infrastructure/ci/lib: a change there invalidates the evidence and selects all apps.
        for name in ("infrastructure/ci/lib/gitea.py", "infrastructure/ci/lib/outputs.py"):
            self.assertTrue(relevant(name), name)
            self.assertEqual(affected([name]), list(APPS), name)
        self.assertFalse(relevant("infrastructure/ci/README.md"))
        self.assertEqual(affected(["infrastructure/ci/README.md"]), [])

    def test_transitive_consumers(self):
        self.assertEqual(affected(["frontend/packages/shared/api/index.ts"]), ["console", "extension", "mobile", "pwa"])
        self.assertEqual(affected(["frontend/packages/ui/src/index.ts"]), list(APPS))
        self.assertEqual(affected(["frontend/app/console/src/app/index.ts"]), ["console"])

    def test_conservative_unknown_and_backend(self):
        for path in (".gitleaks.toml", ".gitleaksignore", "frontend/pnpm-lock.yaml", "backend/src/main/kotlin/NewController.kt",
                     "frontend/packages/deleted/index.ts", "frontend/tooling/ci/gate.py",
                     "frontend/tooling/ci/config.json"):
            self.assertEqual(affected([path]), list(APPS), path)

    def test_only_explicit_prose_is_ignored(self):
        self.assertEqual(affected(["README.md", "frontend/README.md", "frontend/docs/architecture.md",
                                   "infrastructure/deployment/production/nginx/conf.d/stayflow.conf", ".github/workflows/cd-backend.yaml"]), [])
        self.assertTrue(relevant("frontend/app/pwa/public/docs/help.md"))

    def test_branch_policy(self):
        base = {"EVENT": "pull_request", "BASE": "main", "HEAD": "release/v1", "REPOSITORY": "owner/repo", "HEAD_REPOSITORY": "owner/repo"}
        self.assertEqual(mode(base), "promote")
        self.assertEqual(mode({**base, "HEAD": "hotfix/fix"}), "publish")
        for changed in ({"HEAD": "feature/fix"}, {"HEAD_REPOSITORY": "fork/repo"}):
            with self.assertRaises(ValueError):
                mode({**base, **changed})
        self.assertEqual(mode({"EVENT": "push", "REF": "refs/heads/release/v1"}), "publish")
        with self.assertRaises(ValueError):
            mode({"EVENT": "push", "REF": "refs/heads/develop"})
        with self.assertRaises(ValueError):
            mode({"EVENT": "push", "REF": "refs/heads/main"})
        self.assertEqual(mode({**base, "BASE": "develop"}), "check")
        # Any same-repository branch may target a release; it runs full checks (develop content inherits).
        for head in ("feature/fix", "develop", "hotfix/fix"):
            self.assertEqual(mode({**base, "BASE": "release/v1", "HEAD": head}), "check")
        for repository in ("fork/repo", ""):
            with self.assertRaises(ValueError):
                mode({**base, "BASE": "release/v1", "HEAD": "feature/fix", "HEAD_REPOSITORY": repository})

    def test_release_inherits_only_unchanged_protected_develop_content(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def git_command(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True).strip()
            git_command("init", "-q")
            git_command("config", "user.email", "ci@example.invalid")
            git_command("config", "user.name", "CI fixture")
            source = root / "frontend/app/console/source.ts"
            source.parent.mkdir(parents=True)
            source.write_text("validated")
            git_command("add", "."); git_command("commit", "-qm", "validated develop")
            git_command("branch", "release/v1")
            source.write_text("validated again")
            git_command("add", "."); git_command("commit", "-qm", "new validated develop")
            validated = git_command("rev-parse", "HEAD")
            git_command("update-ref", "refs/remotes/origin/develop", validated)
            common = {"SOURCE_SHA": validated, "REPOSITORY": "owner/repo", "HEAD_REPOSITORY": "owner/repo"}
            for event in (
                {"EVENT": "push", "REF": "refs/heads/release/v1"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "sync/develop-copy"},
            ):
                self.assertTrue(inherits_develop_validation({**common, **event}, cwd=root))
            self.assertFalse(inherits_develop_validation(
                {**common, "EVENT": "pull_request", "BASE": "main", "HEAD": "release/v1"}, cwd=root
            ))
            self.assertFalse(inherits_develop_validation(
                {**common, "EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop",
                 "HEAD_REPOSITORY": "fork/repo"}, cwd=root
            ))
            git_command("checkout", "-q", "release/v1")
            git_command("merge", "--no-ff", "-qm", "merge protected develop", validated)
            merged = git_command("rev-parse", "HEAD")
            self.assertTrue(inherits_develop_validation(
                {**common, "SOURCE_SHA": merged, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ))
            # A sync branch merged back from release adds commits develop never sees; the tree still matches.
            git_command("checkout", "-q", "-b", "sync/back-merge", validated)
            git_command("merge", "--no-ff", "-qm", "merge release back", "release/v1")
            git_command("checkout", "-q", "release/v1")
            git_command("merge", "--no-ff", "-qm", "merge sync", "sync/back-merge")
            synced = git_command("rev-parse", "HEAD")
            self.assertTrue(inherits_develop_validation(
                {**common, "SOURCE_SHA": synced, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ))
            source.write_text("direct release change")
            git_command("add", "."); git_command("commit", "-qm", "direct release push")
            changed = git_command("rev-parse", "HEAD")
            self.assertFalse(inherits_develop_validation(
                {**common, "SOURCE_SHA": changed, "EVENT": "push", "REF": "refs/heads/release/v1"}, cwd=root
            ))

    def test_stacked_feature_pr_uses_full_check_mode_and_never_publishes(self):
        env = {"EVENT": "pull_request", "BASE": "feat/checkin", "HEAD": "test/pyramid",
               "REPOSITORY": "owner/repo", "HEAD_REPOSITORY": "owner/repo"}
        self.assertEqual(mode(env), "check")
        with self.assertRaises(ValueError):
            mode({**env, "HEAD_REPOSITORY": "fork/repo"})

    def test_missing_history_runs_all(self):
        with patch('plan.git', side_effect=subprocess.CalledProcessError(1, 'git')):
            self.assertEqual(select({"EVENT": "pull_request", "BASE": "develop", "BASE_SHA": "missing", "SOURCE_SHA": "missing"})['apps'], list(APPS))

    def test_manual_validation_runs_all_apps_and_full_suite_without_publishing(self):
        self.assertEqual(select({"EVENT": "workflow_dispatch", "REF": "refs/heads/hotfix/fix"}),
                         {"mode": "check", "apps": list(APPS), "checks": True, "inherited": False,
                          "suite": "full", "selection": full_selection()})

    def test_develop_derived_release_events_skip_redundant_checks_and_publication(self):
        with patch("plan.inherits_develop_validation", return_value=True):
            for env in (
                {"EVENT": "push", "REF": "refs/heads/release/v1"},
                {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop"},
            ):
                result = select(env)
                self.assertEqual(result["mode"], "check")
                self.assertFalse(result["checks"])
                self.assertTrue(result["inherited"])
                self.assertEqual(result["selection"]["reasons"], ["develop-validation-inherited"])

    def test_fingerprint_tracks_modes_deletions_and_ignores_prose(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, stderr=subprocess.DEVNULL)
            git('init', '-q')
            git('config', 'user.name', 'CI fixture')
            git('config', 'user.email', 'ci@example.test')
            source = root / 'frontend/app/pwa/source.ts'
            source.parent.mkdir(parents=True)
            source.write_text('one')
            def commit():
                git('add', '.')
                git('commit', '-qm', 'fixture')
                return fingerprint(cwd=root)
            first = commit()
            (root/'README.md').write_text('prose')
            self.assertEqual(first, commit())
            source.chmod(0o755)
            second = commit()
            self.assertNotEqual(first, second)
            source.rename(source.with_name('renamed.ts'))
            self.assertNotEqual(second, commit())


class GateTests(unittest.TestCase):
    def test_sync_gate_rechecks_parent_and_requires_all_check_and_build_jobs_skipped(self):
        results = {name: {"result": "success" if name == "plan" else "skipped"} for name in evidence.REQUIRED}
        with patch("gate.require_sync") as verify:
            validate(results, checks=False, mode="sync", apps=[])
            verify.assert_called_once()
            for job in results:
                for outcome in ("failure", "cancelled", "skipped" if job == "plan" else "success"):
                    with self.subTest(job=job, outcome=outcome), self.assertRaises(ValueError):
                        validate({**results, job: {"result": outcome}}, checks=False, mode="sync", apps=[])
            for changed in ({"checks": True, "apps": []}, {"checks": False, "apps": ["mobile"]},
                            {"checks": False, "apps": [], "inherited": True}):
                with self.assertRaises(ValueError):
                    validate(results, mode="sync", **changed)
        with patch("gate.require_sync", side_effect=ValueError("changed or unvalidated")), self.assertRaises(ValueError):
            validate(results, checks=False, mode="sync", apps=[])
        verify_release_steps({"gate": {"outcome": "success"}, "verification": {"outcome": "skipped"}}, "sync")

    def results(self):
        return {key: {'result': 'success'} for key in evidence.REQUIRED}

    def test_full_checks_and_every_failure(self):
        results = self.results()
        validate(results, checks=True)
        for job in results:
            for outcome in ('failure', 'cancelled', 'skipped', '', None):
                with self.subTest(job=job, outcome=outcome), self.assertRaises(ValueError):
                    validate({**results, job: {'result': outcome}}, checks=True)

    def test_docs_plan_and_missing_plan(self):
        results = {name: {'result': 'success' if name in ('plan', 'secrets') else 'skipped'} for name in evidence.REQUIRED}
        validate(results, checks=False)
        with self.assertRaises(ValueError):
            validate({**results, 'plan': {'result': 'failure'}}, checks=False)
        with self.assertRaises(ValueError):
            validate(results, checks=None)

    def test_inherited_release_skips_every_redundant_check(self):
        results = self.results()
        for name in (*evidence.CHECKS, "secrets"):
            results[name] = {"result": "skipped"}
        validate(results, checks=False, inherited=True)
        with self.assertRaises(ValueError):
            validate(results, checks=False, inherited=False)

    def test_ios_is_required_for_mobile_and_skipped_for_web_only(self):
        results = self.results()
        validate(results, checks=True, apps=['mobile'])
        with self.assertRaises(ValueError):
            validate({**results, 'ios': {'result': 'skipped'}}, checks=True, apps=['mobile'])
        with self.assertRaises(ValueError):
            validate({**results, 'ios': {'result': 'failure'}}, checks=True, apps=['mobile'])
        validate({**results, 'ios': {'result': 'skipped'}}, checks=True, apps=['pwa'])
        with self.assertRaises(ValueError):
            validate(results, checks=True, apps=['pwa'])

    def test_disabled_mac_requires_skip_but_never_ignores_other_failures(self):
        results = {**self.results(), 'ios': {'result': 'skipped'}}
        validate(results, checks=True, apps=['mobile'], mac_tests=False)
        for outcome in ('failure', 'cancelled', None, 'success'):
            with self.subTest(outcome=outcome), self.assertRaises(ValueError):
                validate({**results, 'ios': {'result': outcome}}, checks=True, mac_tests=False)
        for job in ('plan', 'secrets', 'e2e', 'checks', 'cve', 'sast'):
            with self.subTest(job=job), self.assertRaises(ValueError):
                validate({**results, job: {'result': 'failure'}}, checks=True, mac_tests=False)

    def test_unexpected_inventory(self):
        for results in ({}, {**self.results(), 'unknown': {'result': 'success'}}):
            with self.assertRaises(ValueError):
                validate(results, checks=True)

    def test_release_builds_follow_the_build_plan(self):
        jobs = ('build-web', 'build-ipa', 'build-aab', 'release-manifest')
        idle = {'release_build': False, 'build_web': [], 'build_ipa': False, 'build_aab': False}
        validate_builds({job: {'result': 'skipped'} for job in jobs}, idle)
        for job in jobs:
            with self.subTest(job=job), self.assertRaises(ValueError):
                validate_builds({**{name: {'result': 'skipped'} for name in jobs}, job: {'result': 'success'}}, idle)
        everything = {'release_build': True, 'build_web': ['pwa'], 'build_ipa': True, 'build_aab': True}
        green = {job: {'result': 'success'} for job in jobs}
        validate_builds(green, everything)
        for job in ('build-web', 'release-manifest'):
            for outcome in ('failure', 'cancelled', 'skipped', None):
                with self.subTest(job=job, outcome=outcome), self.assertRaises(ValueError):
                    validate_builds({**green, job: {'result': outcome}}, everything)
        # The store builds are required like the web builds: a failed, cancelled or skipped one is not mergeable.
        for job in ('build-ipa', 'build-aab'):
            for outcome in ('failure', 'cancelled', 'skipped', None):
                with self.subTest(job=job, outcome=outcome), self.assertRaises(ValueError):
                    validate_builds({**green, job: {'result': outcome}}, everything)
        with self.assertRaises(ValueError):
            validate_builds({**green, 'build-aab': {'result': 'success'}}, {**everything, 'build_aab': False})
        # Unchanged re-push: every build reused, only the manifest runs.
        reused = {**idle, 'release_build': True}
        validate_builds({**{job: {'result': 'skipped'} for job in jobs}, 'release-manifest': {'result': 'success'}}, reused)
        with self.assertRaises(ValueError):
            validate_builds({**{job: {'result': 'skipped'} for job in jobs}, 'release-manifest': {'result': 'failure'}}, reused)
        with self.assertRaises(ValueError):
            validate_builds({**{job: {'result': 'skipped'} for job in jobs}, 'build-web': {'result': 'success'},
                             'release-manifest': {'result': 'success'}}, reused)
        for broken in (None, {}, {**idle, 'build_ipa': 'true'}, {**idle, 'build_aab': 'true'}, {**idle, 'build_web': ['pwa']},
                       {k: v for k, v in idle.items() if k != 'build_aab'}):
            with self.subTest(plan=broken), self.assertRaises(ValueError):
                validate_builds({job: {'result': 'skipped'} for job in jobs}, broken)
        with self.assertRaises(ValueError):
            validate_builds({job: {'result': 'skipped'} for job in jobs[:-1]}, idle)

    def test_release_failure_cannot_leave_merge_green(self):
        for mode in ('check', 'publish', 'promote'):
            steps = {'gate': {'outcome': 'success'}, 'verification': {'outcome': 'skipped' if mode == 'check' else 'success'}}
            verify_release_steps(steps, mode)
            for name in steps:
                for outcome in ('failure', 'cancelled', None):
                    with self.assertRaises(ValueError):
                        verify_release_steps({**steps, name: {'outcome': outcome}}, mode)
                with self.assertRaises(ValueError):
                    verify_release_steps({key: value for key, value in steps.items() if key != name}, mode)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(os.environ, {'REPOSITORY': 'owner/repo', 'FE_IMAGE_PREFIX': 'registry/owner/stayflow'})
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.now = datetime.now(timezone.utc)
        self.record = {'schema': 1, 'repository': 'owner/repo', 'fingerprint': 'a'*64,
                       'validated_at': self.now.isoformat(), 'source_sha': 'b'*40, 'run_url': 'https://ci.example/run/1',
                       'apps': list(APPS), 'suite': 'full', 'checks': {name: 'success' for name in evidence.REQUIRED | {'image-cve', 'sbom'}},
                       'images': {app: f'registry/owner/stayflow-{app}@sha256:'+'c'*64 for app in evidence.WEB_APPS},
                       'sboms': {app: 'd'*64 for app in evidence.WEB_APPS}}

    def test_freshness_identity_scope_and_checks(self):
        evidence.validate_record(self.record, 'a'*64, self.now)
        for changed in ({'validated_at': (self.now-timedelta(hours=25)).isoformat()},
                        {'validated_at': (self.now+timedelta(minutes=1)).isoformat()},
                        {'repository': 'fork/repo'}, {'fingerprint': 'f'*64}, {'suite': 'smoke'},
                        {'apps': ['pwa']}, {'checks': {}}, {'images': {}}, {'sboms': {}}):
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                evidence.validate_record({**self.record, **changed}, 'a'*64, self.now)

    def test_disabled_ios_proof_is_rejected_when_mac_tests_are_enabled(self):
        record = {**self.record, 'checks': {**self.record['checks'], 'ios': 'skipped'}}
        with patch.dict(os.environ, {'ENABLE_MAC_TESTS': 'false'}):
            evidence.validate_record(record, 'a'*64, self.now)
            for job in ('e2e', 'checks', 'cve'):
                with self.subTest(job=job), self.assertRaises(ValueError):
                    evidence.validate_record({**record, 'checks': {**record['checks'], job: 'skipped'}}, 'a'*64, self.now)
        for enabled in ('', 'true'):
            with patch.dict(os.environ, {'ENABLE_MAC_TESTS': enabled}), self.assertRaises(ValueError):
                evidence.validate_record(record, 'a'*64, self.now)

    def test_sbom_integrity(self):
        sbom = b'{"bomFormat":"CycloneDX"}'
        self.record['sboms'] = {app: hashlib.sha256(sbom).hexdigest() for app in evidence.WEB_APPS}
        proof = 'a'*64 + '-20260920/record-20260920T000000Z-1.json'
        with patch('evidence.file', side_effect=lambda version, name: json.dumps(self.record).encode() if name.startswith('record-') else sbom):
            evidence.load_record(proof, 'a'*64)
        with patch('evidence.file', side_effect=lambda version, name: json.dumps(self.record).encode() if name.startswith('record-') else b'corrupted'):
            with self.assertRaises(ValueError):
                evidence.load_record(proof, 'a'*64)

    def test_image_check_reaches_the_plain_http_registry(self):
        with patch.dict(os.environ, {'REGISTRY': 'registry', 'REGISTRY_USER': 'user', 'REGISTRY_TOKEN': 'token'}), patch('evidence.subprocess.run') as run:
            evidence.verify_images(self.record)
        inspected = [call.args[0] for call in run.call_args_list if call.args[0][1:3] == ['manifest', 'inspect']]
        self.assertEqual(inspected, [['docker', 'manifest', 'inspect', '--insecure', image] for image in self.record['images'].values()])

    def test_failed_checks_never_publish(self):
        with patch.dict(os.environ, {'CHECK_RESULTS': json.dumps({name: {'result': 'failure'} for name in evidence.REQUIRED})}), patch('evidence.file') as transport:
            with self.assertRaises(ValueError):
                evidence.publish()
            transport.assert_not_called()

    def test_real_http_append_only_and_authentication(self):
        content = {}
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_PUT(self):
                if self.headers.get('Authorization') != 'Basic dXNlcjp0b2tlbg==':
                    self.send_response(401)
                else:
                    data = self.rfile.read(int(self.headers['Content-Length']))
                    self.send_response(409 if self.path in content else 201)
                    content.setdefault(self.path, data)
                self.end_headers()
            def do_GET(self):
                self.send_response(200 if self.path in content else 404)
                self.end_headers()
                self.wfile.write(content.get(self.path, b''))
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with patch.dict(os.environ, {'FE_EVIDENCE_URL': f'http://127.0.0.1:{server.server_port}/api/packages/owner/generic/fixture',
                                         'REGISTRY_USER': 'user', 'REGISTRY_TOKEN': 'token'}):
                evidence.file('version', 'record.json', b'first')
                evidence.file('version', 'record.json', b'first')
                self.assertEqual(evidence.file('version', 'record.json'), b'first')
                with self.assertRaises(HTTPError):
                    evidence.file('version', 'record.json', b'replacement')
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == '__main__':
    # Gate diagnostics are useful interactively; silence them during injected-failure tests.
    import contextlib
    import io
    with contextlib.redirect_stdout(io.StringIO()):
        unittest.main()
