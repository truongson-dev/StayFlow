"""Keep develop validation before merge, Prod seal on release and delivery-only CD on main."""
from pathlib import Path
import re
import unittest

import yaml


WORKFLOWS = Path(__file__).resolve().parents[1] / "workflows"


class WorkflowTriggerTests(unittest.TestCase):
    def test_pr_checks_release_pushes_and_explicit_manual_validation(self):
        for name in ("ci-backend.yaml", "ci-frontend.yaml", "ci-deployment.yaml"):
            with self.subTest(workflow=name):
                # BaseLoader preserves the YAML `on` key rather than interpreting
                # it as a YAML 1.1 boolean. Only trigger strings are inspected.
                workflow = yaml.load((WORKFLOWS / name).read_text(), Loader=yaml.BaseLoader)
                events = workflow["on"]
                expected = {"pull_request", "push"}
                if name in ("ci-backend.yaml", "ci-frontend.yaml"):
                    expected.add("workflow_dispatch")
                self.assertEqual(set(events), expected)
                self.assertEqual(events["pull_request"]["branches"], ["develop", "release/**"])
                self.assertEqual(events["push"]["branches"], ["release/**"])
                self.assertNotIn("branches-ignore", events["push"])

    def test_deployment_keeps_a_green_job_but_skips_redundant_verification(self):
        workflow = yaml.load((WORKFLOWS / "ci-deployment.yaml").read_text(), Loader=yaml.BaseLoader)
        steps = workflow["jobs"]["verify"]["steps"]
        for event in ("pull_request", "push"):
            self.assertIn("backend/ci/policy.py", workflow["on"][event]["paths"])
        plan = next(index for index, step in enumerate(steps) if step.get("id") == "plan")
        self.assertEqual(steps[plan]["run"], "python3 -B infrastructure/deployment/ci-checks/inherited-validation.py")
        script = (WORKFLOWS.parents[1] / "infrastructure/deployment/ci-checks/inherited-validation.py").read_text()
        self.assertIn("inherits_develop_validation", script)
        self.assertIn("validated_parent", script)
        for step in steps[plan + 1:]:
            self.assertEqual(step.get("if"), "steps.plan.outputs.inherited != 'true'", step.get("name"))

    def test_unchanged_release_policy_reaches_planners_gates_and_build_lane(self):
        for name in ("ci-backend.yaml", "ci-frontend.yaml"):
            workflow = load(name)
            self.assertEqual(workflow["env"]["BASE_SHA"], "${{ github.event.pull_request.base.sha || github.event.before }}")
            for job_name in ("plan", "merge-gate"):
                job = workflow["jobs"][job_name]
                self.assertEqual(job["permissions"], {"contents": "read", "actions": "read"})
                self.assertEqual(job["env"]["CI_ACTIONS_TOKEN"], "${{ secrets.GITEA_TOKEN }}")
                checkout = next(step for step in job["steps"] if step.get("uses", "").startswith("actions/checkout@"))
                self.assertEqual(checkout["with"]["fetch-depth"], "0")
                sparse = checkout["with"].get("sparse-checkout")
                if sparse:
                    self.assertIn("/backend/ci/", sparse)
            self.assertIn("needs.plan.outputs.mode != 'sync'", workflow["jobs"]["secrets"]["if"])
        backend = load("ci-backend.yaml")["jobs"]
        for step in backend["plan"]["steps"]:
            if step.get("name") in ("Record compilation plan for frontend consumers", "Publish compilation plan"):
                self.assertEqual(step["if"], "steps.plan.outputs.mode != 'sync'")
        self.assertEqual(backend["branch-policy"]["needs"], "plan")
        self.assertEqual(next(s for s in backend["branch-policy"]["steps"] if "unittest" in s.get("run", ""))["if"],
                         "needs.plan.outputs.mode != 'sync'")
        frontend = load("ci-frontend.yaml")["jobs"]
        steps = frontend["plan"]["steps"]
        builds = next(step for step in steps if step.get("id") == "builds")
        self.assertEqual(builds["env"]["MODE"], "${{ steps.plan.outputs.mode }}")
        tests = next(step for step in steps if "unittest" in step.get("run", ""))
        self.assertGreater(steps.index(tests), next(i for i, s in enumerate(steps) if s.get("id") == "plan"))
        self.assertEqual(tests["if"], "steps.plan.outputs.mode != 'sync'")

    def test_backend_gate_fetches_blobs_before_checkout_without_lazy_network_reads(self):
        # Sparse checkout implicitly enables blob:none in actions/checkout.
        # Its later promisor fetch is outside the action's fetch retry loop (#467).
        job = load("ci-backend.yaml")["jobs"]["merge-gate"]
        checkout = next(step for step in job["steps"] if step.get("uses", "").startswith("actions/checkout@"))
        options = checkout["with"]
        self.assertEqual(options["fetch-depth"], "0")
        self.assertFalse(options.get("sparse-checkout"))
        self.assertFalse(options.get("filter"))
        self.assertEqual(options["persist-credentials"], "false")

    def test_moved_tests_keep_a_workflow_that_runs_them_on_the_changes_that_matter(self):
        # infrastructure/ci/tests: every non-sync backend run, with the runner and Waydroid sources checked out.
        job = load("ci-backend.yaml")["jobs"]["branch-policy"]
        [step] = [s for s in job["steps"] if "infrastructure/ci/tests" in s.get("run", "")]
        self.assertEqual(step["run"], "python3 -B -m unittest discover -s infrastructure/ci/tests")
        self.assertEqual(step["if"], "needs.plan.outputs.mode != 'sync'")
        sparse = next(s for s in job["steps"] if s.get("uses", "").startswith("actions/checkout@"))["with"]["sparse-checkout"].split()
        for path in ("/backend/ci/", "/infrastructure/ci/runner/", "/infrastructure/ci/tests/", "/infrastructure/ci/waydroid/lease.py"):
            self.assertIn(path, sparse)
        # .github/tests (workflow and cache regressions): whenever a workflow or composite action changes.
        events = load("ci-deployment.yaml")["on"]
        for trigger in ("pull_request", "push"):
            for path in (".github/workflows/**", ".github/actions/**", ".github/tests/**"):
                self.assertIn(path, events[trigger]["paths"], trigger)

    def test_deployment_runs_the_staging_tests_only_when_staging_changed(self):
        workflow = yaml.load((WORKFLOWS / "ci-deployment.yaml").read_text(), Loader=yaml.BaseLoader)
        for event in ("pull_request", "push"):
            self.assertIn("infrastructure/deployment/**", workflow["on"][event]["paths"])
            self.assertIn(".github/workflows/**", workflow["on"][event]["paths"])
        [step] = [s for s in workflow["jobs"]["verify"]["steps"] if "staging-tests.sh" in s.get("run", "")]
        self.assertEqual(step["run"], "bash infrastructure/deployment/ci-checks/staging-tests.sh")
        script = (WORKFLOWS.parents[1] / "infrastructure/deployment/ci-checks/staging-tests.sh").read_text()
        self.assertIn('git diff --quiet "$BASE_SHA...$SOURCE_SHA" -- infrastructure/deployment/staging .github/workflows/staging.yaml',
                      script)
        self.assertLess(script.index("exit 0"), script.index("unittest discover -s infrastructure/deployment/staging/tests"))
        self.assertEqual(step["env"]["BASE_SHA"], "${{ github.event.pull_request.base.sha || github.event.before }}")

    def assert_store_lane_fails_hard(self, job, steps):
        """A staging store build, signature or upload failure is a red run: no warn-only step, no warning output."""
        self.assertEqual({"job", "install", "build", "publish", "fetch", "upload"} - set(steps), set())
        for step in job["steps"]:
            self.assertNotIn("continue-on-error", step, step.get("name"))
            self.assertNotIn("warning", step.get("run", "") + step.get("id", ""), step.get("name"))
        self.assertNotIn("outputs", job)
        # The upload runs whenever the store has no receipt yet, and only a successful earlier step lets it run.
        self.assertEqual(steps["upload"]["if"], "steps.job.outputs.upload == 'true'")

    def test_staging_testflight_secrets_stay_in_their_step_and_this_repository(self):
        job = load("ci-frontend.yaml")["jobs"]["build-ipa"]
        self.assertIn("github.event.pull_request.head.repo.full_name == github.repository", job["if"])
        self.assertEqual(job["runs-on"], "stayflow-ios")
        apple = {"IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64", "ASC_PRIVATE_KEY"}
        self.assertFalse(apple & set(job.get("env", {})))
        steps = {step.get("id"): step for step in job["steps"]}
        self.assertEqual({key for key in steps["build"]["env"] if key in apple},
                         {"IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64"})
        self.assertEqual({key for key in steps["upload"]["env"] if key in apple}, {"ASC_PRIVATE_KEY"})
        for name, step in steps.items():
            if name not in ("build", "upload"):
                self.assertFalse(apple & set(step.get("env", {})), name)
        self.assert_store_lane_fails_hard(job, steps)

    def test_ios_dev_client_is_manual_tests_first_and_keeps_apple_secrets_in_its_build_step(self):
        workflow = load("dev-client.yaml")
        # Only a dispatch starts it: no pull request, so no fork can reach its secrets; the branch is "Use workflow from".
        self.assertEqual(workflow["on"], {"workflow_dispatch": ""})
        self.assertNotIn("inputs", str(workflow["on"]))
        self.assertEqual(workflow["concurrency"], {"group": "ios-dev-client", "cancel-in-progress": "false"})
        # One job and one native build: no Simulator build next to the archive.
        self.assertEqual(list(workflow["jobs"]), ["build"])
        job = workflow["jobs"]["build"]
        self.assertEqual(job["runs-on"], "stayflow-ios")
        self.assertEqual(job["env"]["APPS"], '["mobile"]')
        runs = [step.get("run") for step in job["steps"]]
        self.assertNotIn("ci-ios.mjs", str(runs))
        # The tests of the shipped app code come before the build, unconditionally: a red test never builds.
        tests = ["node frontend/tooling/ci/check.mjs types", "node frontend/tooling/ci/check.mjs unit shipped"]
        build = "python3 frontend/tooling/ci/dev-client/ios_dev_client.py build"
        self.assertEqual(runs.index("node frontend/tooling/ci/check.mjs install") + 1, runs.index(tests[0]))
        self.assertEqual(runs.index(tests[0]) + 1, runs.index(tests[1]))
        self.assertEqual(runs.index(tests[1]) + 1, runs.index(build))
        self.assertFalse([step for step in job["steps"] if step.get("run") in (*tests, build) and "if" in step])
        checkout = next(step for step in job["steps"] if step.get("uses", "").startswith("actions/checkout@"))
        self.assertEqual(checkout["with"], {"ref": "${{ github.sha }}", "persist-credentials": "false"})
        apple = {"IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_PROFILE_BASE64", "IOS_DEV_PROFILE_BASE64", "ASC_PRIVATE_KEY"}
        self.assertFalse(apple & set(job.get("env", {})))
        acting = [step for step in job["steps"] if apple & set(step.get("env", {}))]
        self.assertEqual([step["run"] for step in acting], [build])
        self.assertEqual({key for key in acting[0]["env"] if key in apple},
                         {"IOS_CERTIFICATE_BASE64", "IOS_CERTIFICATE_PASSWORD", "IOS_DEV_PROFILE_BASE64", "ASC_PRIVATE_KEY"})
        self.assertEqual(acting[0]["env"]["IOS_DEV_PROFILE_BASE64"], "${{ secrets.IOS_DEV_PROFILE_BASE64 }}")
        # The signing step never sees the production profile; the cleanup runs even when the build dies.
        self.assertNotIn("IOS_PROFILE_BASE64", acting[0]["env"])
        [cleanup] = [step for step in job["steps"] if step.get("run", "").endswith("ios_dev_client.py cleanup")]
        self.assertEqual(cleanup["if"], "always()")
        self.assertEqual(job["steps"][-1], cleanup)

    def test_staging_aab_secrets_stay_in_their_step_and_on_the_signing_runner(self):
        job = load("ci-frontend.yaml")["jobs"]["build-aab"]
        self.assertIn("github.event.pull_request.head.repo.full_name == github.repository", job["if"])
        # The release key lives only where the Prod seal and CD already hold it.
        self.assertEqual(job["runs-on"], "stayflow-distribution-android")
        self.assertEqual(load("prod-seal.yaml")["jobs"]["android"]["runs-on"], job["runs-on"])
        secrets = {"DISTRIBUTION_ANDROID_BUILD_ENV_JSON", "STAYFLOW_RELEASE_KEYSTORE_BASE64", "STAYFLOW_RELEASE_PROPERTIES_BASE64",
                   "GOOGLE_SERVICES_JSON_BASE64", "PLAY_SERVICE_ACCOUNT_JSON"}
        self.assertFalse(secrets & set(job.get("env", {})))
        steps = {step.get("id"): step for step in job["steps"]}
        self.assertEqual({key for key in steps["build"]["env"] if key in secrets}, {"DISTRIBUTION_ANDROID_BUILD_ENV_JSON"})
        self.assertEqual({key for key in steps["upload"]["env"] if key in secrets}, {"PLAY_SERVICE_ACCOUNT_JSON"})
        self.assertEqual(steps["build"]["env"]["DISTRIBUTION_ANDROID_BUILD_ENV_JSON"],
                         "${{ secrets.DISTRIBUTION_ANDROID_BUILD_ENV_JSON }}")
        for name, step in steps.items():
            if name not in ("build", "upload"):
                self.assertFalse(secrets & set(step.get("env", {})), name)
        self.assert_store_lane_fails_hard(job, steps)
        workflow = load("ci-frontend.yaml")["jobs"]
        for waiter in ("release-manifest", "merge-gate"):
            self.assertIn("build-aab", workflow[waiter]["needs"])

    def test_release_web_build_gives_the_staging_extension_its_run_number(self):
        # artifacts.py build-web stamps the CI run as the extension's fourth manifest version part.
        job = load("ci-frontend.yaml")["jobs"]["build-web"]
        self.assertEqual(job["env"]["RUN_NUMBER"], "${{ github.run_number }}")

    def test_prod_seal_gives_the_android_build_its_run_number(self):
        step = next(step for step in load("prod-seal.yaml")["jobs"]["android"]["steps"] if step.get("id") == "build")
        self.assertEqual(step["env"]["RUN_NUMBER"], "${{ github.run_number }}")
        # CD uploads the sealed number and verifies the bundle with the same signing fingerprint; it never rebuilds.
        upload = next(step for step in load("cd-distribution.yaml")["jobs"]["android"]["steps"] if "run.py upload" in step.get("run", ""))
        self.assertIn("ANDROID_SIGNING_SHA256", upload["env"])
        self.assertNotIn("RUN_NUMBER", upload["env"])

    def test_store_android_builds_use_the_signing_runners_four_cpus_and_only_its_own_cache(self):
        seal = next(step for step in load("prod-seal.yaml")["jobs"]["android"]["steps"] if step.get("id") == "build")
        self.assertEqual(seal["env"]["MOBILE_GRADLE_WORKERS"], "4")
        # The Prod seal builds from a clean Gradle home.
        self.assertFalse([step for step in load("prod-seal.yaml")["jobs"]["android"]["steps"]
                          if step.get("uses", "").startswith("actions/cache")])
        # The staging AAB's Gradle home is the signing runner's own volume, never an actions/cache entry a PR runner wrote.
        self.assertFalse([step for step in load("ci-frontend.yaml")["jobs"]["build-aab"]["steps"]
                          if step.get("uses", "").startswith("actions/cache")])
        text = (WORKFLOWS.parents[1] / "frontend/tooling/ci/release/aab.sh").read_text()
        self.assertIn("gradle_home=/var/cache/stayflow-gradle", text)
        self.assertIn("MOBILE_GRADLE_WORKERS=4 GRADLE_USER_HOME=$gradle_home", text)

    def test_staging_aab_never_runs_outside_release_builds(self):
        job = load("ci-frontend.yaml")["jobs"]["build-aab"]
        self.assertIn("needs.plan.outputs.release_build == 'true'", job["if"])
        self.assertIn("needs.plan.outputs.build_aab == 'true'", job["if"])


# Anything that compiles, packages or produces an image/app file. Main only resolves the seal and delivers.
BUILD_COMMANDS = re.compile(
    r"pnpm\b[^\n]*\b(build|prebuild|install)\b|docker (buildx )?build|\bnpm (run|ci|install)\b|mvnw|\bmvn\b|gradle"
    r"|expo (prebuild|export)|xcodebuild|build_app|fastlane[^\n]*\bgym\b|run\.py build|artifacts\.py|(?<![\w-])web\.sh"
    r"|image\.sh|package\.sh|build-clients|build-web|bundletool")


def load(name):
    return yaml.load((WORKFLOWS / name).read_text(), Loader=yaml.BaseLoader)


def main_workflows():
    for path in sorted(WORKFLOWS.glob("*.y*ml")):
        workflow = yaml.load(path.read_text(), Loader=yaml.BaseLoader)
        push = workflow["on"].get("push") if isinstance(workflow["on"], dict) else None
        if isinstance(push, dict) and "main" in push.get("branches", []):
            yield path.name, workflow


class ProductionDeliveryTests(unittest.TestCase):
    def test_main_triggers_only_the_three_delivery_workflows(self):
        self.assertEqual([name for name, _ in main_workflows()], ["cd-backend.yaml", "cd-distribution.yaml", "cd-web.yaml"])

    def test_main_triggered_workflows_run_no_build_commands(self):
        for name, workflow in main_workflows():
            for job_name, job in workflow["jobs"].items():
                for step in job.get("steps", []):
                    with self.subTest(workflow=name, job=job_name, step=step.get("name")):
                        self.assertIsNone(BUILD_COMMANDS.search(step.get("run", "")))
                        self.assertNotIn("setup-node", step.get("uses", ""))
                        self.assertNotIn("setup-java", step.get("uses", ""))

    def test_host_side_web_deploy_only_pulls_sealed_digests(self):
        script = (WORKFLOWS.parents[1] / "infrastructure/deployment/production/deploy-web.sh").read_text()
        self.assertIsNone(BUILD_COMMANDS.search(script))
        self.assertIn("--pull never", script)

    def test_cd_backend_ships_only_the_production_folder_the_host_runs(self):
        steps = load("cd-backend.yaml")["jobs"]["deploy"]["steps"]
        [sync] = [step for step in steps if step.get("name") == "Sync deployment scripts"]
        self.assertIn("tar -C infrastructure/deployment ", sync["run"])
        self.assertIn("--exclude=production/tests --exclude=production/seal.py -cf - production |", sync["run"])
        self.assertEqual(load("cd-backend.yaml")["jobs"]["deploy"]["env"]["REMOTE_DIR"], "/srv/stayflow/release/deployment")

    def test_every_main_job_waits_for_the_seal_of_main_tree(self):
        for name, workflow in main_workflows():
            with self.subTest(workflow=name):
                jobs = workflow["jobs"]
                resolver = "image" if name == "cd-backend.yaml" else "seal"
                self.assertIn("infrastructure/deployment/production/seal.py resolve", str(jobs[resolver]["steps"]))
                for job_name, job in jobs.items():
                    if job_name == resolver:
                        continue
                    needs = job.get("needs", [])
                    self.assertIn(resolver, [needs] if isinstance(needs, str) else needs, job_name)
                    # A failed seal must stop the job: no always()/failure() escape hatch.
                    self.assertNotRegex(job.get("if", ""), r"always\(\)|failure\(\)|cancelled\(\)")

    def test_prod_seal_is_manual_and_release_only(self):
        workflow = load("prod-seal.yaml")
        self.assertEqual(set(workflow["on"]), {"workflow_dispatch"})
        self.assertEqual(workflow["jobs"]["precondition"]["if"], "startsWith(github.ref, 'refs/heads/release/')")
        self.assertIn("seal.py precondition", str(workflow["jobs"]["precondition"]["steps"]))
        self.assertEqual(workflow["concurrency"]["cancel-in-progress"], "false")
        for app in ("extension", "android", "ios"):
            self.assertEqual(workflow["jobs"][app]["needs"], "precondition")
            # The build pattern that guards main must recognise the builds that belong here.
            self.assertRegex("\n".join(step.get("run", "") for step in workflow["jobs"][app]["steps"]), BUILD_COMMANDS)
        seal = workflow["jobs"]["seal"]
        self.assertEqual(seal["if"], "always() && needs.precondition.result == 'success'")
        self.assertIn("seal.py write", str(seal["steps"]))
        ios = next(step for step in workflow["jobs"]["ios"]["steps"] if step.get("id") == "build")
        self.assertEqual(ios["continue-on-error"], "true")

    def test_deploys_stay_behind_their_switches(self):
        self.assertEqual(load("cd-backend.yaml")["jobs"]["deploy"]["if"], "vars.DEPLOY_ENABLED == 'true'")
        self.assertEqual(load("cd-web.yaml")["jobs"]["deploy"]["if"], "vars.WEB_DEPLOY_ENABLED == 'true'")
        self.assertEqual(load("cd-distribution.yaml")["jobs"]["gitea-release"]["if"],
                         "vars.DISTRIBUTION_RELEASE_ENABLED == 'true'")

    def test_the_ios_update_notice_is_a_timer_that_touches_nothing_unless_a_build_waits(self):
        workflow = load("cd-ios-notice.yaml")
        events = workflow["on"]
        self.assertEqual(set(events), {"schedule", "workflow_dispatch"})
        self.assertEqual(events["schedule"], [{"cron": "*/30 * * * *"}])
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        # Its own group: sharing CD Distribution's could cancel a queued delivery; neither run is ever cancelled.
        self.assertEqual(workflow["concurrency"], {"group": "cd-ios-notice", "cancel-in-progress": "false"})
        plan, notice = workflow["jobs"]["plan"], workflow["jobs"]["notice"]
        self.assertEqual(plan["outputs"], {"pending": "${{ steps.plan.outputs.pending }}"})
        self.assertIn("run.py notice-plan", str(plan["steps"]))
        self.assertEqual(notice["needs"], "plan")
        self.assertEqual(notice["if"], "needs.plan.outputs.pending == 'true'")
        self.assertIn("run.py notice", str(notice["steps"]))
        # Apple's secrets and the Mac runner exist only after the ledger says a notice is pending.
        self.assertEqual(notice["runs-on"], "stayflow-ios")
        self.assertNotEqual(plan["runs-on"], "stayflow-ios")
        self.assertNotRegex(str(plan), r"ASC_|APP_RELEASE_PUBLISH_TOKEN")
        steps = {step.get("name"): step for step in notice["steps"]}
        acting = next(step for step in notice["steps"] if "run.py notice" in step.get("run", ""))
        self.assertEqual({key for key in acting["env"] if key.startswith("ASC_") or key == "APP_RELEASE_PUBLISH_TOKEN"},
                         {"ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY", "APP_RELEASE_PUBLISH_TOKEN"})
        self.assertEqual(acting["env"]["DISTRIBUTION_IOS_ENABLED"], "${{ vars.DISTRIBUTION_IOS_ENABLED }}")
        self.assertEqual(plan["steps"][1]["env"]["DISTRIBUTION_IOS_ENABLED"], "${{ vars.DISTRIBUTION_IOS_ENABLED }}")
        for name, step in steps.items():
            if step is not acting:
                self.assertNotRegex(str(step.get("env", {})), r"ASC_|APP_RELEASE_PUBLISH_TOKEN", name)
        self.assertNotRegex(" ".join(step.get("run", "") for job in workflow["jobs"].values() for step in job["steps"]),
                            BUILD_COMMANDS)

    def test_deployment_checks_run_when_the_update_notice_workflow_changes(self):
        events = load("ci-deployment.yaml")["on"]
        for trigger in ("pull_request", "push"):
            self.assertIn(".github/workflows/**", events[trigger]["paths"], trigger)

    def test_sparse_release_tooling_jobs_check_out_the_distribution_helpers(self):
        # The release tooling and its tests import infrastructure/deployment/distribution (Android versionCode, AAB checks).
        for name, job in load("ci-frontend.yaml")["jobs"].items():
            checkout = next((step for step in job.get("steps", []) if step.get("uses", "").startswith("actions/checkout@")), None)
            runs = " ".join(step.get("run", "") for step in job.get("steps", []))
            if checkout is None or "sparse-checkout" not in checkout.get("with", {}):
                continue
            if "frontend/tooling/ci/release/artifacts.py" in runs or "frontend/tooling/ci/tests" in runs:
                with self.subTest(job=name):
                    self.assertIn("/infrastructure/deployment/distribution/", checkout["with"]["sparse-checkout"].split())

    def test_every_sparse_checkout_of_ci_code_has_the_shared_lib(self):
        # backend/ci, the frontend tooling, the distribution and staging scripts import infrastructure/ci/lib by path.
        users = ("/backend/ci/", "/backend/ci/pin.py", "/frontend/tooling/ci/", "/infrastructure/ci/runner/",
                 "/infrastructure/deployment/distribution/")
        seen = 0
        for path in sorted(WORKFLOWS.glob("*.yaml")):
            for name, job in load(path.name).get("jobs", {}).items():
                for step in job.get("steps", []):
                    sparse = step.get("with", {}).get("sparse-checkout", "").split()
                    if step.get("uses", "").startswith("actions/checkout@") and set(users) & set(sparse):
                        seen += 1
                        with self.subTest(workflow=path.name, job=name):
                            self.assertIn("/infrastructure/ci/lib/", sparse)
        self.assertGreater(seen, 10)

    def test_changes_to_the_shared_lib_trigger_the_lanes_that_run_it(self):
        for name in ("ci-deployment.yaml", "cd-backend.yaml"):
            events = load(name)["on"]
            for trigger in ("pull_request", "push"):
                if trigger in events:
                    with self.subTest(workflow=name, trigger=trigger):
                        self.assertIn("infrastructure/ci/lib/**", events[trigger]["paths"])
        # CI Backend and CI Frontend always run on develop/release pull requests; their path policies are tested
        # beside them (backend/ci/tests and frontend/tooling/ci/tests).
        for name in ("ci-backend.yaml", "ci-frontend.yaml"):
            self.assertNotIn("paths", load(name)["on"]["pull_request"])


if __name__ == "__main__":
    unittest.main()
