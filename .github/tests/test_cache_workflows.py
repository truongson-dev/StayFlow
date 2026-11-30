"""Cross-workflow cache safety and lifecycle regressions."""
from pathlib import Path
import unittest
import yaml

ROOT = Path(__file__).resolve().parents[2]


def read(relative):
    return yaml.safe_load((ROOT / relative).read_text())


class CacheWorkflowTests(unittest.TestCase):
    def test_sparse_jobs_can_load_every_local_action(self):
        for file in (ROOT / ".github/workflows").glob("*.yaml"):
            for name, job in yaml.safe_load(file.read_text())["jobs"].items():
                sparse = None
                for step in job.get("steps", []):
                    if step.get("uses", "").startswith("actions/checkout@"):
                        sparse = step.get("with", {}).get("sparse-checkout")
                    if step.get("uses", "").startswith("./.github/actions/"):
                        self.assertTrue((ROOT / step["uses"] / "action.yml").is_file())
                        if sparse:
                            self.assertIn("/.github/actions/", sparse, (file.name, name))

    def test_java_restore_happens_before_setup_and_save_after_success(self):
        steps = read(".github/actions/setup-java/action.yml")["runs"]["steps"]
        self.assertTrue(steps[0]["uses"].startswith("actions/cache/restore@"))
        self.assertTrue(steps[1]["uses"].startswith("actions/setup-java@"))
        self.assertIs(steps[1]["with"]["check-latest"], False)
        self.assertTrue(steps[2]["uses"].startswith("actions/cache/save@"))
        self.assertNotIn("always()", steps[2]["if"])
        self.assertEqual(steps[0]["with"], steps[2]["with"])

    def test_download_caches_exclude_credentials(self):
        for file in [*(ROOT / ".github/workflows").glob("*.yaml"),
                     *(ROOT / ".github/actions").glob("*/action.yml")]:
            doc = yaml.safe_load(file.read_text())
            jobs = doc.get("jobs", {"composite": doc.get("runs", {})})
            for job in jobs.values():
                for step in job.get("steps", []):
                    if step.get("uses", "").startswith("actions/cache"):
                        paths = step["with"]["path"].splitlines()
                        for path in paths:
                            self.assertNotIn(path.strip(), ["~", "~/", "~/.m2", "~/.docker", "~/.ssh"])
                            self.assertNotIn("settings.xml", path)
                            self.assertNotIn("backend-docker", path)

    def assert_self_healing_key(self, steps, restore, where):
        """Content hash plus UTC day: a partial snapshot is replaced by the next day's first run."""
        key = restore["with"]["key"]
        content, day = key.rsplit("-${{ steps.", 1)
        day = "${{ steps." + day
        self.assertRegex(day, r"^\$\{\{ steps\.[a-z-]+\.outputs\.day \}\}$", where)
        day_step = day[len("${{ steps."):-len(".outputs.day }}")]
        ids = [s.get("id") for s in steps]
        self.assertIn(day_step, ids, where)
        self.assertLess(ids.index(day_step), steps.index(restore), where)
        self.assertRegex(steps[ids.index(day_step)]["run"], r"scan\.sh cache-key$", where)
        self.assertIn("${{ hashFiles(", content, where)
        prefix = content[:content.index("${{ hashFiles(")]
        self.assertEqual(restore["with"]["restore-keys"].splitlines(), [content + "-", prefix], where)

    def test_maven_downloads_are_saved_in_every_consumer(self):
        for filename in ["ci-backend.yaml", "ci-frontend.yaml", "ci-advisory-cache.yaml"]:
            for name, job in read(".github/workflows/" + filename)["jobs"].items():
                restores = [s for s in job["steps"] if s.get("id") == "maven-cache"]
                if not restores:
                    continue
                restored = restores[0]["with"]
                saves = [s for s in job["steps"] if s.get("uses", "").startswith("actions/cache/save@")
                         and s.get("with", {}).get("key") == restored["key"]]
                self.assertEqual(len(saves), 1, (filename, name))
                self.assertEqual(saves[0]["with"]["path"], restored["path"])
                self.assertIn("~/.m2/wrapper", restored["path"])
                self.assertIn("github.job", restored["key"])
                self.assertIn("hashFiles('backend/pom.xml'", restored["key"])
                self.assert_self_healing_key(job["steps"], restores[0], (filename, name))

    def test_gradle_snapshot_is_stable_and_saved_only_after_success(self):
        e2e = read(".github/workflows/ci-frontend.yaml")["jobs"]["e2e"]["steps"]
        gradle = next(s for s in e2e if s.get("id") == "android-cache")
        saves = [s for s in e2e if s.get("uses", "").startswith("actions/cache/save@")
                 and s.get("with", {}).get("key") == gradle["with"]["key"]]
        self.assertEqual(len(saves), 1)
        self.assertEqual(saves[0]["with"]["path"], gradle["with"]["path"])
        key = gradle["with"]["key"]
        self.assertIn("frontend-android-gradle-v4-${{ hashFiles(", key)
        self.assertNotIn("outputs.day", key)
        for source in ("pnpm-lock.yaml", "app.config.ts", "plugins/**",
                       "build-test-apk.mjs", "robolectric.gradle", "mobile.sh", "config.json"):
            self.assertIn(source, key)
        self.assertEqual(gradle["with"]["restore-keys"].splitlines(),
                         ["frontend-android-gradle-v4-", "frontend-android-gradle-v3-"])
        self.assertIn("steps.journeys.outcome == 'success'", saves[0]["if"])
        self.assertIn("steps.android-cache.outcome == 'success'", saves[0]["if"])
        self.assertIn("steps.android-cache.outputs.cache-hit != 'true'", saves[0]["if"])
        journeys = next(s for s in e2e if s.get("id") == "journeys")
        self.assertLess(e2e.index(journeys), e2e.index(saves[0]))
        self.assertTrue(all(path.startswith("frontend/.ci-gradle/")
                            for path in gradle["with"]["path"].splitlines()))

    def test_staging_restores_but_never_saves_caches(self):
        """Staging deploys the CI image; it only reuses CI Frontend's pnpm store."""
        for name, job in read(".github/workflows/staging.yaml")["jobs"].items():
            for step in job["steps"]:
                uses = step.get("uses", "")
                if uses.startswith("actions/cache"):
                    self.assertTrue(uses.startswith("actions/cache/restore@"), name)

    def test_cache_keys_name_content_not_the_run(self):
        """A run-scoped key never hits, so every run saved another full copy and filled the runner."""
        for file in [*(ROOT / ".github/workflows").glob("*.yaml"),
                     *(ROOT / ".github/actions").glob("*/action.yml")]:
            doc = yaml.safe_load(file.read_text())
            jobs = doc.get("jobs", {"composite": doc.get("runs", {})})
            for name, job in jobs.items():
                for step in job.get("steps", []):
                    if step.get("uses", "").startswith("actions/cache"):
                        for field in ("key", "restore-keys"):
                            value = str(step["with"].get(field, ""))
                            self.assertNotIn("github.run_id", value, (file.name, name, field))
                            self.assertNotIn("github.run_attempt", value, (file.name, name, field))

    def test_cleanup_and_package_save_are_guarded_by_initialization(self):
        jobs = read(".github/workflows/ci-frontend.yaml")["jobs"]
        for name in ("checks", "e2e"):
            steps = jobs[name]["steps"]
            packages = next(s for s in steps if s.get("id") == "package-cache")
            self.assertIn("~/.cache/pnpm", packages["with"]["path"])
            install = next(s for s in steps if s.get("id") == "packages")
            self.assertIn("package-cache.outputs.cache-hit", install["env"]["PNPM_CACHE_HIT"])
            save = next(s for s in steps if s.get("name") == "Preserve downloaded packages before checks")
            self.assertIn("steps.packages.outcome == 'success'", save["if"])
        services = next(s for s in jobs["e2e"]["steps"] if s.get("name") == "Remove run-owned services")
        self.assertIn("steps.docker-setup.outcome == 'success'", services["if"])
        files = next(s for s in jobs["e2e"]["steps"] if s.get("name") == "Remove build output")
        self.assertEqual(files["if"], "always() && steps.remote.outputs.handled != 'true'")
