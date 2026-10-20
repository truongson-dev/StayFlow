"""Release build lane: per-artifact identity, write-once records and the per-commit manifest, offline."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
import plistlib
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "release"))
import artifacts  # noqa: E402
from gate import validate_builds  # noqa: E402

STAGING = "https://service-server.shrew-krait.ts.net:14001"
PREFIX = "registry/owner/stayflow"


def ipa_bytes(build="11.42", bundle="com.diid.stayflow", directory=None):
    """A minimal IPA: bundled JavaScript and the Info.plist identity the lane checks."""
    path = Path(directory or tempfile.mkdtemp()) / "fixture.ipa"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("Payload/StayFlow.app/main.jsbundle", "js")
        archive.writestr("Payload/StayFlow.app/Info.plist", plistlib.dumps(
            {"CFBundleIdentifier": bundle, "CFBundleShortVersionString": "0.1.11", "CFBundleVersion": build}))
    data = path.read_bytes()
    path.unlink()
    return data


class IdentityTests(unittest.TestCase):
    def repository(self, directory):
        root = Path(directory)
        files = {
            "frontend/package.json": "{}", "frontend/pnpm-lock.yaml": "lock", "frontend/pnpm-workspace.yaml": "w",
            "frontend/tsconfig.base.json": "{}", "frontend/packages/shared/index.ts": "shared",
            "frontend/tooling/ci/config.json": json.dumps({"androidImage": "android@sha256:" + "a" * 64}),
            "frontend/tooling/ci/toolchain.sh": "pull", "frontend/tooling/ci/next.Dockerfile": "FROM node",
            "frontend/tooling/ci/release/artifacts.py": "lane", "frontend/tooling/ci/release/web.sh": "web",
            "frontend/tooling/ci/release/extension.sh": "ext",
            "frontend/tooling/ci/release/ipa.sh": "ipa", "frontend/tooling/ci/release/aab.sh": "aab",
            "infrastructure/deployment/distribution/build.py": "build", "infrastructure/deployment/distribution/core.py": "core",
            "infrastructure/deployment/distribution/android.Dockerfile": "FROM android", "frontend/app/pwa/page.tsx": "pwa",
            "frontend/app/console/page.tsx": "console", "frontend/app/extension/main.ts": "extension",
            "frontend/app/mobile/app.config.ts": "mobile", "frontend/app/mobile/plugins/native.js": "plugin",
            "backend/src/Main.kt": "backend", ".github/workflows/ci-frontend.yaml": "workflow",
        }
        for path, content in files.items():
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            (root / path).write_text(content)
        self.git(root, "init", "-q")
        self.commit(root)
        return root

    def git(self, root, *args):
        return subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, root):
        self.git(root, "add", "-A")
        self.git(root, "-c", "user.name=CI", "-c", "user.email=ci@example.test", "commit", "-qm", "fixture", "--allow-empty")
        return self.git(root, "rev-parse", "HEAD")

    def prints(self, root, settings=None):
        return {name: artifacts.fingerprint(name, "HEAD", root, settings) for name in artifacts.ARTIFACTS}

    def changed(self, root, path, content, settings=None):
        before = self.prints(root, settings)
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text(content)
        self.commit(root)
        after = self.prints(root, settings)
        return {name for name in artifacts.ARTIFACTS if before[name] != after[name]}

    def test_each_artifact_rebuilds_only_for_its_own_inputs(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.repository(directory)
            self.assertEqual(self.changed(root, "frontend/app/pwa/page.tsx", "pwa 2"), {"pwa"})
            self.assertEqual(self.changed(root, "frontend/app/console/page.tsx", "console 2"), {"console"})
            self.assertEqual(self.changed(root, "frontend/app/console/public/landing-page/qr/store.svg", "qr"), {"console"})
            self.assertEqual(self.changed(root, "frontend/tooling/ci/console_asset_check.py", "asset gate"), {"console"})
            self.assertEqual(self.changed(root, "frontend/app/extension/main.ts", "extension 2"), {"extension"})
            self.assertEqual(self.changed(root, "frontend/app/mobile/plugins/native.js", "plugin 2"), {"ipa", "aab"})
            self.assertEqual(self.changed(root, "frontend/tooling/ci/toolchain.sh", "pull 2"), set())
            self.assertEqual(self.changed(root, "frontend/tooling/ci/release/aab.sh", "aab 2"), {"aab"})
            self.assertEqual(self.changed(root, "infrastructure/deployment/distribution/android.Dockerfile", "FROM android:2"), {"aab"})
            self.assertEqual(self.changed(root, "infrastructure/deployment/distribution/build.py", "build 2"), {"ipa", "aab"})
            self.assertEqual(self.changed(root, "frontend/tooling/ci/next.Dockerfile", "FROM node:2"), {"pwa", "console"})
            self.assertEqual(self.changed(root, "frontend/tooling/ci/release/ipa.sh", "ipa 2"), {"ipa"})
            self.assertEqual(self.changed(root, "frontend/tooling/ci/config.json",
                                          json.dumps({"androidImage": "android@sha256:" + "b" * 64})), {"aab"})
            everything = set(artifacts.ARTIFACTS)
            self.assertEqual(self.changed(root, "frontend/packages/shared/index.ts", "shared 2"), everything)
            self.assertEqual(self.changed(root, "frontend/pnpm-lock.yaml", "lock 2"), everything)
            self.assertEqual(self.changed(root, "frontend/tooling/ci/release/artifacts.py", "lane 2"), everything)

    def test_prose_backend_and_workflow_edits_reuse_every_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.repository(directory)
            for path in ("frontend/app/pwa/README.md", "frontend/app/mobile/docs/guide.txt", "frontend/packages/shared/AGENTS.md",
                         "backend/src/Main.kt", ".github/workflows/ci-frontend.yaml", "frontend/README.md"):
                with self.subTest(path=path):
                    self.assertEqual(self.changed(root, path, "edited " + path), set())
            # Markdown served to users is content, not prose.
            self.assertEqual(self.changed(root, "frontend/app/pwa/public/README.md", "served"), {"pwa"})

    def test_build_configuration_is_part_of_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.repository(directory)
            settings = artifacts.config()
            before = self.prints(root, settings)
            settings["artifacts"]["console"]["env"]["NEXT_PUBLIC_BASE_PATH"] = "/other"
            after = self.prints(root, settings)
            self.assertEqual({name for name in artifacts.ARTIFACTS if before[name] != after[name]}, {"console"})

    def test_missing_app_inputs_fail_instead_of_hashing_nothing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.repository(directory)
            self.git(root, "rm", "-rq", "frontend/app/console")
            self.commit(root)
            with self.assertRaises(ValueError):
                artifacts.fingerprint("console", "HEAD", root)

    def test_repository_configuration_matches_the_release_contract(self):
        settings = artifacts.config()
        self.assertEqual(set(settings["artifacts"]), set(artifacts.ARTIFACTS))
        for name in artifacts.ARTIFACTS:
            for prefix in artifacts.inputs(name, settings):
                with self.subTest(name=name, prefix=prefix):
                    # Read the commit, not the worktree: the CI plan job checks out sparsely.
                    kind = artifacts.git("cat-file", "-t", f"HEAD:{prefix.rstrip('/')}").decode().strip()
                    self.assertEqual(kind, "tree" if prefix.endswith("/") else "blob")
        pwa, console = settings["artifacts"]["pwa"]["env"], settings["artifacts"]["console"]["env"]
        self.assertEqual((pwa["NEXT_PUBLIC_BASE_PATH"], console["NEXT_PUBLIC_BASE_PATH"]), ("/guest", "/console"))
        self.assertEqual(settings["artifacts"]["extension"]["env"]["WXT_API_BASE_URL"], STAGING)
        self.assertEqual(settings["artifacts"]["extension"]["env"]["WXT_CONSOLE_URL"], "https://service-server.shrew-krait.ts.net:14003/console")
        for name in ("ipa", "aab"):
            self.assertEqual(settings["artifacts"][name]["env"]["EXPO_PUBLIC_API_BASE_URL"], STAGING)
            self.assertEqual(settings["artifacts"][name]["env"]["EXPO_PUBLIC_CONSOLE_URL"], "https://service-server.shrew-krait.ts.net:14003/console")

    def test_build_environment_is_explicit_and_console_identity_is_deterministic(self):
        with patch.dict(os.environ, {"NEXT_PUBLIC_CLIENT_BUILD": "random", "WXT_API_BASE_URL": "http://127.0.0.1",
                                     "RUN_NUMBER": "5200"}):
            console = artifacts.environment("console", "f" * 64)
            extension = artifacts.environment("extension", "e" * 64)
        self.assertEqual(extension["STAYFLOW_EXTENSION_BUILD"], "5200")
        self.assertEqual(console["NEXT_PUBLIC_CLIENT_BUILD"], "f" * 64)
        self.assertEqual((console["STAYFLOW_BUILD_ENV"], console["RELEASE_FINGERPRINT"]), ("provided", "f" * 64))
        self.assertEqual(extension["WXT_API_BASE_URL"], STAGING)
        self.assertNotIn("NEXT_PUBLIC_CLIENT_BUILD", artifacts.environment("pwa", "a" * 64).keys() - os.environ.keys())

    def test_the_staging_extension_build_is_the_run_number_within_one_chrome_version_part(self):
        self.assertEqual(artifacts.extension_build({"RUN_NUMBER": "65535"}), "65535")
        for run in ("", "0", "65536", "12a", "-1"):
            with self.subTest(run=run), self.assertRaisesRegex(ValueError, "65535"):
                artifacts.extension_build({"RUN_NUMBER": run})

    def test_staging_mobile_builds_stop_without_the_store_firebase_config(self):
        # FCM push on staging needs the store app's Firebase config, as infrastructure/deployment/distribution/build.py builds it.
        release = artifacts.ROOT / "frontend/tooling/ci/release"
        env = {k: v for k, v in os.environ.items() if not k.startswith("GOOGLE_SERVICES_")}
        env.update(EXPO_PUBLIC_API_BASE_URL=STAGING, EXPO_PUBLIC_CONSOLE_URL="https://service-server.shrew-krait.ts.net:14003/console", IPA_BUILD_NUMBER="11.1", PATH="/usr/bin:/bin")
        result = subprocess.run(["bash", str(release / "ipa.sh"), "build"], env=env, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("GOOGLE_SERVICES_PLIST_BASE64", result.stderr)
        ipa = (release / "ipa.sh").read_text()
        self.assertLess(ipa.index('export GOOGLE_SERVICES_PLIST="$temporary/GoogleService-Info.plist"'), ipa.index("cli prebuild"))
        self.assertLess(ipa.index("unset GOOGLE_SERVICES_PLIST_BASE64"), ipa.index("cli prebuild"))

    def test_firebase_secret_is_never_decoded_through_a_here_string(self):
        # Older bash writes a here-string or here-document to a temp file: the encoded secret must be piped instead.
        release = artifacts.ROOT / "frontend/tooling/ci/release"
        code = [line for line in (release / "ipa.sh").read_text().splitlines() if not line.lstrip().startswith("#")]
        self.assertEqual([line for line in code if "<<" in line], [])

    def test_firebase_secrets_reach_only_the_mobile_build_steps(self):
        import yaml
        workflow = yaml.safe_load((artifacts.ROOT / ".github/workflows/ci-frontend.yaml").read_text())
        for job, key, wanted in (("build-ipa", "GOOGLE_SERVICES_PLIST_BASE64", {"build"}),):
            steps = workflow["jobs"][job]["steps"]
            self.assertNotIn(key, workflow["jobs"][job].get("env", {}))
            holders = {step.get("id") for step in steps if key in (step.get("env") or {})}
            self.assertEqual(holders, wanted)
            for step in steps:
                if key in (step.get("env") or {}):
                    self.assertEqual(step["env"][key], "${{ secrets.%s }}" % key)

    def test_every_release_event_builds_and_nothing_else_does(self):
        for env in ({"EVENT": "push", "REF": "refs/heads/release/v1"},
                    {"EVENT": "workflow_dispatch", "REF": "refs/heads/release/v1"},
                    {"EVENT": "pull_request", "BASE": "release/v1"}):
            self.assertTrue(artifacts.release_event(env), env)
        for env in ({"EVENT": "pull_request", "BASE": "develop"}, {"EVENT": "pull_request", "BASE": "main"},
                    {"EVENT": "workflow_dispatch", "REF": "refs/heads/develop"}, {"EVENT": "push", "REF": "refs/heads/main"}):
            self.assertFalse(artifacts.release_event(env), env)

    def app_json(self, directory, build):
        path = Path(directory) / "frontend/app/mobile/app.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"expo": {"version": "0.1.12", "ios": {"buildNumber": build}}}))
        return Path(directory)

    def test_staging_build_numbers_sit_between_production_builds_and_always_rise(self):
        def order(value):
            return tuple(int(part) for part in value.split("."))  # Apple compares build strings per component.
        with tempfile.TemporaryDirectory() as directory:
            root = self.app_json(directory, "12")
            first, later = (artifacts.ipa_build_number({"RUN_NUMBER": run}, root) for run in ("5123", "5124"))
            self.assertEqual((first, later), ("11.5123", "11.5124"))
            self.assertLess(order("11"), order(first))   # after the previous production build
            self.assertLess(order(first), order(later))  # every staging run rises
            self.assertLess(order(later), order("12"))   # below the production build Prod seal makes from N
            self.assertLess(order("12"), order(artifacts.ipa_build_number({"RUN_NUMBER": "1"}, self.app_json(directory, "13"))))
            self.assertTrue(artifacts.STAGING_BUILD.fullmatch(first))
            self.assertIsNone(artifacts.STAGING_BUILD.fullmatch("12"))  # never a production-shaped number
            for build, run in (("1", "5"), ("12", ""), ("12", "0"), ("x", "5")):
                with self.subTest(build=build, run=run), self.assertRaises(ValueError):
                    artifacts.ipa_build_number({"RUN_NUMBER": run}, self.app_json(directory, build))

    def test_android_version_codes_are_the_ci_run_number(self):
        for run in ("1", "3294", "1832", "2100000000"):
            self.assertEqual(artifacts.android_version_code({"RUN_NUMBER": run}), run)
        for run in ("", "0", "03294", "-1", "1.5", "2100000001", "12345678901", "x", None):
            with self.subTest(run=run), self.assertRaises(ValueError):
                artifacts.android_version_code({"RUN_NUMBER": run} if run is not None else {})

    def test_the_aab_script_writes_the_run_number_with_the_shared_helper(self):
        release = Path(__file__).resolve().parents[1] / "release"
        text = (release / "aab.sh").read_text()
        self.assertIn('artifacts.py set-version-code "$mobile/android/app/build.gradle"', text)
        with tempfile.TemporaryDirectory() as directory:
            gradle = Path(directory) / "build.gradle"
            gradle.write_text("android {\n    defaultConfig {\n        versionCode 16\n    }\n}\n")
            command = [sys.executable, "-B", str(release / "artifacts.py"), "set-version-code", str(gradle)]
            done = subprocess.run(command, capture_output=True, text=True, env={**os.environ, "AAB_VERSION_CODE": "3294"})
            self.assertEqual((done.returncode, "versionCode 3294" in gradle.read_text()), (0, True), done.stderr)
            refused = subprocess.run(command, capture_output=True, text=True, env={**os.environ, "AAB_VERSION_CODE": "0"})
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("versionCode 3294", gradle.read_text())

    def test_staging_release_labels_are_the_rc_or_branch_and_fit_the_play_release_name(self):
        env = {"SOURCE_SHA": "abcdef0" + "1" * 33, "EVENT": "push", "REF": "refs/heads/release/v0.1.12"}
        with patch("artifacts.git", return_value=b"v0.1.12-rc.2\n"):
            self.assertEqual(artifacts.play_label(env), "STAGING v0.1.12-rc.2 abcdef0")
        with patch("artifacts.git", return_value=b""):
            self.assertEqual(artifacts.play_label(env), "STAGING release/v0.1.12 abcdef0")
            with self.assertRaises(ValueError):
                artifacts.play_label({**env, "REF": "refs/heads/develop"})
            with self.assertRaisesRegex(ValueError, "50 characters"):
                artifacts.play_label({**env, "REF": "refs/heads/release/v" + "9" * 40})

    def test_the_aab_environment_unpacks_only_the_release_key_and_firebase(self):
        stored = {"STAYFLOW_RELEASE_KEYSTORE_BASE64": "keystore", "STAYFLOW_RELEASE_PROPERTIES_BASE64": "properties",
                  "GOOGLE_SERVICES_JSON_BASE64": "firebase", "EXPO_PUBLIC_API_BASE_URL": "https://production.test",
                  "DISTRIBUTION_API_ORIGIN": "https://production.test"}
        with patch.dict(os.environ, {"RUN_NUMBER": "3294", artifacts.ANDROID_BUILD_ENV: json.dumps(stored)}):
            env = artifacts.environment("aab", "f" * 64)
            self.assertEqual(env["AAB_VERSION_CODE"], "3294")
            self.assertEqual({key: env[key] for key in artifacts.ANDROID_SECRETS},
                             {"STAYFLOW_RELEASE_KEYSTORE_BASE64": "keystore", "STAYFLOW_RELEASE_PROPERTIES_BASE64": "properties",
                              "GOOGLE_SERVICES_JSON_BASE64": "firebase"})
            self.assertNotIn(artifacts.ANDROID_BUILD_ENV, env)  # the whole secret never reaches the build
            self.assertEqual(env["EXPO_PUBLIC_API_BASE_URL"], STAGING)  # never the production backend
            self.assertNotIn("DISTRIBUTION_API_ORIGIN", env)
            for broken in ("", "not json", "[]", json.dumps({**stored, "GOOGLE_SERVICES_JSON_BASE64": " "}),
                           json.dumps({k: v for k, v in stored.items() if k != "STAYFLOW_RELEASE_KEYSTORE_BASE64"}),
                           json.dumps({**stored, "STAYFLOW_RELEASE_PROPERTIES_BASE64": 1})):
                with self.subTest(secret=broken[:20]), patch.dict(os.environ, {artifacts.ANDROID_BUILD_ENV: broken}), \
                        self.assertRaises(ValueError) as error:
                    artifacts.environment("aab", "f" * 64)
                self.assertNotIn("keystore", str(error.exception))  # never the secret's content

    def test_aab_archives_need_a_bundle_config_and_base_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            aab = Path(directory) / "app.aab"
            entries = ["BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/dex/classes.dex"]
            for missing in (None, *entries[:2]):
                with zipfile.ZipFile(aab, "w") as archive:
                    for name in entries:
                        if name != missing:
                            archive.writestr(name, "x")
                with self.subTest(missing=missing):
                    if missing:
                        with self.assertRaises(ValueError):
                            artifacts.check_mobile(aab, "aab")
                    else:
                        artifacts.check_mobile(aab, "aab")

    def test_testflight_label_names_the_rc_or_the_release_branch(self):
        env = {"SOURCE_SHA": "abcdef0" + "1" * 33, "EVENT": "push", "REF": "refs/heads/release/v0.1.11"}
        with patch("artifacts.git", return_value=b"v0.1.11-rc.2\nother\n"):
            self.assertEqual(artifacts.testflight_label(env), f"STAGING v0.1.11-rc.2 abcdef0 → {STAGING}")
        with patch("artifacts.git", return_value=b""):
            self.assertEqual(artifacts.testflight_label(env), f"STAGING release/v0.1.11 abcdef0 → {STAGING}")
            self.assertEqual(artifacts.testflight_label({**env, "EVENT": "pull_request", "BASE": "release/v0.1.11"}),
                             f"STAGING release/v0.1.11 abcdef0 → {STAGING}")
            with self.assertRaises(ValueError):
                artifacts.testflight_label({**env, "REF": "refs/heads/develop"})


class PlanTests(unittest.TestCase):
    def test_only_unverified_artifacts_build_and_gate_accepts_the_plan(self):
        env = {"EVENT": "push", "REF": "refs/heads/release/v1", "SOURCE_SHA": "a" * 40}
        reusable = {"pwa"}
        with patch("artifacts.fingerprint", side_effect=lambda name, ref: name * 4), \
                patch("artifacts.find", side_effect=lambda name, value: {} if name in reusable else None):
            result = artifacts.plan(env)
        self.assertEqual((result["build_web"], result["build_ipa"], result["build_aab"]),
                         (["console", "extension"], True, True))
        self.assertEqual(result["fingerprints"]["ipa"], "ipaipaipaipa")
        self.assertNotIn("fingerprints", result["builds"])
        jobs = {"build-web": "success", "build-ipa": "success", "build-aab": "success", "release-manifest": "success"}
        validate_builds({job: {"result": outcome} for job, outcome in jobs.items()}, result["builds"])
        for job in ("build-ipa", "build-aab"):
            for outcome in ("failure", "cancelled", "skipped"):
                with self.subTest(job=job, outcome=outcome), self.assertRaises(ValueError):
                    validate_builds({**{name: {"result": "success"} for name in jobs}, job: {"result": outcome}}, result["builds"])

    def test_a_stored_store_build_runs_its_job_only_until_its_receipt_exists(self):
        env = {"EVENT": "push", "REF": "refs/heads/release/v1", "SOURCE_SHA": "a" * 40}
        for state, wanted in (("pending", True), ("uploaded", False)):
            with self.subTest(state=state), patch("artifacts.fingerprint", side_effect=lambda name, ref: name * 4), \
                    patch("artifacts.find", return_value={}), patch("artifacts.upload_state", return_value=state):
                result = artifacts.plan(env)
                self.assertEqual((result["build_ipa"], result["build_aab"]), (wanted, wanted))

    def test_sync_push_never_looks_up_builds_or_publishes_a_manifest(self):
        with patch.object(artifacts, "require_sync") as verify, \
             patch.object(artifacts, "fingerprint") as fingerprint, patch.object(artifacts, "find") as find:
            result = artifacts.plan({"MODE": "sync"})
        verify.assert_called_once()
        fingerprint.assert_not_called()
        find.assert_not_called()
        self.assertEqual(result["builds"], {"release_build": False, "build_web": [], "build_ipa": False,
                                          "build_aab": False})
        with patch.object(artifacts, "require_sync", side_effect=ValueError("changed")), self.assertRaises(ValueError):
            artifacts.plan({"MODE": "sync"})

    def test_non_release_events_plan_nothing(self):
        with patch("artifacts.find") as lookup:
            result = artifacts.plan({"EVENT": "pull_request", "BASE": "develop"})
        lookup.assert_not_called()
        self.assertEqual(result["builds"], {"release_build": False, "build_web": [], "build_ipa": False,
                                          "build_aab": False})
        validate_builds({job: {"result": "skipped"} for job in ("build-web", "build-ipa", "build-aab", "release-manifest")},
                        result["builds"])

class ArchiveTests(unittest.TestCase):
    def test_extension_zip_is_flat_stable_and_bound_to_staging(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "chrome-mv3"
            (source / "assets").mkdir(parents=True)
            built = {"host_permissions": [STAGING + "/*"], "version": "0.1.12.5200", "version_name": "0.1.12"}
            (source / "manifest.json").write_text(json.dumps(built))
            (source / "assets/app.js").write_text("app")
            first, second = Path(directory) / "first.zip", Path(directory) / "second.zip"
            artifacts.zip_extension(source, first, STAGING)
            artifacts.zip_extension(source, second, STAGING)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            self.assertEqual(sorted(zipfile.ZipFile(first).namelist()), ["assets/app.js", "manifest.json"])
            with self.assertRaises(ValueError):
                artifacts.zip_extension(source, first, "http://127.0.0.1:8080")
            for version, name in (("0.1.12", None), ("0.1.12.5200", None), ("0.1.12.5200", "0.1.11")):
                with self.subTest(version=version, name=name):
                    (source / "manifest.json").write_text(json.dumps({**built, "version": version, "version_name": name}))
                    with self.assertRaisesRegex(ValueError, "X.Y.Z.<run>"):
                        artifacts.zip_extension(source, first, STAGING)
            (source / "manifest.json").write_text(json.dumps(built))
            nested = Path(directory) / "nested.zip"
            with zipfile.ZipFile(nested, "w") as archive:
                archive.writestr("manifest.json", json.dumps({"host_permissions": [STAGING + "/*"]}))
                archive.writestr("chrome-mv3/manifest.json", "{}")
            with self.assertRaises(ValueError):
                artifacts.check_extension(nested, STAGING)
            with self.assertRaises(ValueError):
                artifacts.zip_extension(Path(directory) / "missing", first, STAGING)

    def test_mobile_archives_need_bundled_javascript(self):
        with tempfile.TemporaryDirectory() as directory:
            ipa = Path(directory) / "app.ipa"
            ipa.write_bytes(ipa_bytes(directory=directory))
            artifacts.check_mobile(ipa, "ipa")
            with zipfile.ZipFile(ipa, "w") as archive:
                archive.writestr("Payload/StayFlow.app/Info.plist", "x")
            with self.assertRaises(ValueError):
                artifacts.check_mobile(ipa, "ipa")
            # Only com.diid.stayflow with a staging-shaped build number (never a production integer).
            for build, bundle in (("12", "com.diid.stayflow"), ("11.42", "com.other.app")):
                ipa.write_bytes(ipa_bytes(build, bundle, directory))
                with self.subTest(build=build, bundle=bundle), self.assertRaises(ValueError):
                    artifacts.check_mobile(ipa, "ipa")


class StoreAndroidBuildTests(unittest.TestCase):
    """frontend/app/mobile/android.sh: 1 worker on developer machines, 4 on the signing runner; phone ABIs only."""
    SCRIPT = Path(__file__).resolve().parents[4] / "frontend/app/mobile/android.sh"

    def test_only_the_two_fixed_worker_profiles_build(self):
        for workers in ("2", "8", "4; true"):
            with self.subTest(workers=workers):
                result = subprocess.run(["bash", str(self.SCRIPT), "aab"], capture_output=True, text=True,
                                        env={"PATH": os.environ["PATH"], "HOME": tempfile.gettempdir(), "MOBILE_GRADLE_WORKERS": workers})
                self.assertEqual(result.returncode, 2)
                self.assertIn("Unsupported MOBILE_GRADLE_WORKERS", result.stderr)
        text = self.SCRIPT.read_text()
        self.assertIn("1) heap=${MOBILE_GRADLE_HEAP:-2048m}", text)
        self.assertIn("4) heap=${MOBILE_GRADLE_HEAP:-4096m}", text)
        self.assertIn('--max-workers="$workers"', text)

    def test_the_store_bundle_ships_phone_abis_only(self):
        aab = next(line for line in self.SCRIPT.read_text().splitlines() if line.strip().startswith("aab) build"))
        self.assertIn("-PreactNativeArchitectures=armeabi-v7a,arm64-v8a", aab)


class Gitea(BaseHTTPRequestHandler):
    """Generic packages: write-once PUT (409), GET, and the v1 file listing with server-side SHA-256."""
    content = {}

    def log_message(self, *args):
        pass

    def do_PUT(self):
        if self.headers.get("Authorization") != "Basic dXNlcjp0b2tlbg==":
            self.send_response(401)
        else:
            data = self.rfile.read(int(self.headers["Content-Length"]))
            self.send_response(409 if self.path in self.content else 201)
            self.content.setdefault(self.path, data)
        self.end_headers()

    def do_GET(self):
        if self.path.startswith("/api/v1/packages/") and self.path.endswith("/files"):
            prefix = self.path[:-len("/files")].replace("/api/v1/packages/", "/api/packages/") + "/"
            items = [{"name": path[len(prefix):], "sha256": hashlib.sha256(data).hexdigest()}
                     for path, data in self.content.items() if path.startswith(prefix)]
            body = json.dumps(items).encode() if items else b""
            self.send_response(200 if items else 404)
        else:
            body = self.content.get(self.path, b"")
            self.send_response(200 if self.path in self.content else 404)
        self.end_headers()
        self.wfile.write(body)


class PackageTests(unittest.TestCase):
    def setUp(self):
        Gitea.content = {}
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Gitea)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.output = Path(self.directory.name)
        base = f"http://127.0.0.1:{self.server.server_port}/api/packages/owner/generic"
        self.fingerprints = {name: hashlib.sha256(name.encode()).hexdigest() for name in artifacts.ARTIFACTS}
        for active in (patch.dict(os.environ, {
                "FE_BUILD_URL": base + "/stayflow-frontend-build", "FE_RELEASE_URL": base + "/stayflow-release-frontend",
                "REGISTRY_USER": "user", "REGISTRY_TOKEN": "token", "REPOSITORY": "owner/repo", "FE_IMAGE_PREFIX": PREFIX,
                "SOURCE_SHA": "c" * 40, "RUN_URL": "https://ci.example/run/1", "RUN_NUMBER": "3294",
                "RELEASE_FINGERPRINTS": json.dumps(self.fingerprints)}),
                patch("artifacts.OUTPUT", self.output),
                patch("artifacts.ROOT", self.output),
                patch("artifacts.expected_fingerprint", side_effect=lambda name: self.fingerprints[name]),
                patch("evidence.verify_images")):
            active.start()
            self.addCleanup(active.stop)

    def build(self, name, content=None):
        if name in ("pwa", "console"):
            reports = self.output / "frontend/test-results/ci/images"
            reports.mkdir(parents=True, exist_ok=True)
            (reports / f"{name}.digest").write_text(f"{PREFIX}-{name}@sha256:" + hashlib.sha256(name.encode()).hexdigest())
            (reports / f"{name}-sbom.json").write_text(json.dumps({"bomFormat": "CycloneDX", "name": name}))
        else:
            default = ipa_bytes(directory=self.directory.name) if name == "ipa" else name.encode()
            (self.output / artifacts.config()["artifacts"][name]["file"]).write_bytes(content or default)
        return artifacts.publish(name)

    def test_records_are_write_once_and_reused_only_when_stored_bytes_verify(self):
        record = self.build("extension", b"first zip")
        self.assertEqual(artifacts.find("extension", self.fingerprints["extension"]), record)
        # A concurrent second build of the same inputs adopts the first verified record.
        self.assertEqual(self.build("extension", b"second zip")["sha256"], record["sha256"])
        self.assertIsNone(artifacts.find("ipa", self.fingerprints["ipa"]))
        # A record whose file vanished is not reusable.
        stored = [path for path in Gitea.content if path.endswith(record["file"])]
        Gitea.content.pop(stored[0])
        self.assertIsNone(artifacts.find("extension", self.fingerprints["extension"]))

    def test_image_records_require_their_sbom_and_registry_manifest(self):
        record = self.build("pwa")
        self.assertTrue(record["image"].startswith(f"{PREFIX}-pwa@sha256:"))
        self.assertEqual(artifacts.find("pwa", self.fingerprints["pwa"]), record)
        with patch("evidence.verify_images", side_effect=subprocess.CalledProcessError(1, "docker")):
            self.assertIsNone(artifacts.find("pwa", self.fingerprints["pwa"]))

    def test_records_from_other_identities_are_rejected(self):
        record = self.build("extension")
        for changed in ({"repository": "fork/repo"}, {"fingerprint": "0" * 64}, {"artifact": "pwa"}, {"file": "other.zip"},
                        {"source_sha": "short"}, {"schema": 2}):
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                artifacts.validate_record({**record, **changed}, "extension", self.fingerprints["extension"])

    def manifest(self, **env):
        with patch("artifacts.git", return_value=b"d" * 40 + b"\n"):
            return artifacts.manifest({**os.environ, **env})

    def test_manifest_requires_every_build_and_both_store_deliveries(self):
        for name in ("pwa", "console"):
            self.build(name)
        with self.assertRaisesRegex(ValueError, "builds are missing: extension, ipa, aab"):
            self.manifest()
        self.build("extension")
        with self.assertRaisesRegex(ValueError, "builds are missing: ipa, aab"):
            self.manifest()
        self.build("ipa")
        self.build("aab")
        # Built but not delivered to the stores: no manifest, so staging cannot deploy the commit.
        with self.assertRaisesRegex(ValueError, r"not delivered: TestFlight \(ipa\), Google Play internal \(aab\)"):
            self.manifest()
        self.upload()
        with self.assertRaisesRegex(ValueError, r"not delivered: Google Play internal \(aab\)"):
            self.manifest()
        self.assertNotIn("manifest.json", artifacts.releases().listing("c" * 40))
        self.upload_aab()
        result = self.manifest()
        self.assertEqual(set(result), {"schema", "sha", "tree", "pwa_image", "console_image", "extension", "ipa",
                                       "testflight", "aab", "play_internal"})
        self.assertEqual(result["extension"], {"file": "extension.zip", "sha256": hashlib.sha256(b"extension").hexdigest()})
        # First manifest wins: a later run verifies and returns the published one.
        self.assertEqual(self.manifest(), result)

    def upload(self, deliver=None, exists=None, share=None):
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.11"}
        with patch("artifacts.git", return_value=b"v0.1.11-rc.1\n"):
            return artifacts.upload_testflight(env, deliver or (lambda path, changelog: None), exists, share)

    def test_the_delivered_build_is_shared_with_testers_before_the_receipt(self):
        self.build("ipa")
        steps = []
        self.upload(lambda path, changelog: steps.append("upload"), lambda path, build: False,
                    lambda path, build: steps.append(("share", path.name, build)))
        self.assertEqual(steps, ["upload", ("share", "stayflow-staff.ipa", "11.42")])
        # A recorded delivery was shared before its receipt existed: nothing is shared again.
        self.upload(lambda *args: self.fail("re-upload"), lambda *args: self.fail("asked"), lambda *args: self.fail("re-share"))

    def test_a_failed_share_leaves_no_receipt_and_a_rerun_shares_the_build_the_store_holds(self):
        self.build("ipa")
        def unshared(path, build):
            raise ValueError("App Store Connect does not have exactly one internal TestFlight group named StayFlow Internal")
        with self.assertRaisesRegex(ValueError, "internal TestFlight group"):
            self.upload(lambda path, changelog: None, lambda path, build: False, unshared)
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")
        shared = []
        receipt = self.upload(lambda *args: self.fail("duplicate upload"), lambda path, build: True,
                              lambda path, build: shared.append(build))
        self.assertEqual((shared, receipt["source"]), (["11.42"], "store"))
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "uploaded")

    def test_testflight_asks_the_store_then_uploads_a_missing_build_and_records_the_receipt(self):
        record = self.build("ipa")
        self.assertEqual(record["build_number"], "11.42")
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")
        asked, calls = [], []
        receipt = self.upload(lambda path, changelog: calls.append((path.name, changelog)),
                              lambda path, build: asked.append((path.name, build)) or False)
        self.assertEqual(asked, [("stayflow-staff.ipa", "11.42")])
        self.assertEqual(calls, [("stayflow-staff.ipa", f"STAGING v0.1.11-rc.1 ccccccc → {STAGING}")])
        self.assertEqual((receipt["build_number"], receipt["sha256"], receipt["source"]), ("11.42", record["sha256"], "upload"))
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "uploaded")
        # The recorded delivery is skipped: neither the store nor the uploader is called again.
        self.assertEqual(self.upload(lambda *args: self.fail("re-upload"), lambda *args: self.fail("asked again")), receipt)

    def test_a_build_the_store_already_holds_is_recorded_without_uploading(self):
        record = self.build("ipa")
        receipt = self.upload(lambda *args: self.fail("upload of a delivered build"), lambda path, build: build == "11.42")
        self.assertEqual((receipt["build_number"], receipt["sha256"], receipt["source"]), ("11.42", record["sha256"], "store"))
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "uploaded")
        self.assertTrue(any(path.endswith("/testflight.json") for path in Gitea.content))

    def test_a_rerun_recovers_from_a_failed_upload_and_from_a_lost_receipt_without_cleanup(self):
        self.build("ipa")
        delivered = set()
        def exists(path, build):
            return build in delivered
        def offline(path, changelog):
            raise RuntimeError("upload_to_testflight step failed")
        with self.assertRaises(RuntimeError):
            self.upload(offline, exists)
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")  # nothing recorded
        def killed_after_upload(path, changelog):
            delivered.add("11.42")
            raise RuntimeError("runner lost after the store accepted the bundle")
        with self.assertRaises(RuntimeError):
            self.upload(killed_after_upload, exists)
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")
        # The next run finds the build in the store: it records it and never uploads a duplicate.
        receipt = self.upload(lambda *args: self.fail("duplicate upload"), exists)
        self.assertEqual((receipt["build_number"], receipt["source"]), ("11.42", "store"))
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "uploaded")

    def test_a_store_that_cannot_answer_blocks_the_upload(self):
        self.build("ipa")
        def processing(path, build):
            raise RuntimeError("TestFlight build 11.42 is still processing at Apple; rerun this job later")
        with self.assertRaisesRegex(RuntimeError, "still processing"):
            self.upload(lambda *args: self.fail("upload while the store cannot answer"), processing)
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")

    def test_a_concurrent_run_that_recorded_the_delivery_first_wins(self):
        self.build("ipa")
        winner = []
        def exists(path, build):
            winner.append(self.upload(lambda *args: None, lambda *args: False))  # the other run finishes first
            return True
        receipt = self.upload(lambda *args: self.fail("upload"), exists)
        self.assertEqual(receipt, winner[0])
        self.assertEqual(receipt["source"], "upload")

    def test_missing_upload_credentials_fail_before_the_store_is_asked(self):
        self.build("ipa")
        def unready():
            raise ValueError("ASC_KEY_ID is required")
        publish = type(sys)("publish")
        publish.testflight, publish.testflight_ready = (lambda *args: self.fail("upload without credentials")), unready
        publish.testflight_has_build = lambda *args: self.fail("asked without credentials")
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.11"}
        with patch.dict(sys.modules, {"publish": publish}), patch("artifacts.git", return_value=b""), \
                self.assertRaisesRegex(ValueError, "ASC_KEY_ID"):
            artifacts.upload_testflight(env)
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")

    def test_the_default_testflight_path_asks_for_the_ipa_build_and_version_before_uploading(self):
        self.build("ipa")
        calls = []
        publish = type(sys)("publish")
        publish.testflight_ready = lambda: calls.append("ready")
        publish.testflight_has_build = lambda build, version: calls.append(("exists", build, version)) or False
        publish.testflight = lambda path, note: calls.append(("upload", path.name, note))
        publish.testflight_share = lambda build, version: calls.append(("share", build, version))
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.11"}
        with patch.dict(sys.modules, {"publish": publish}), patch("artifacts.git", return_value=b"v0.1.11-rc.1\n"):
            artifacts.upload_testflight(env)
        self.assertEqual(calls, ["ready", ("exists", "11.42", "0.1.11"),
                                 ("upload", "stayflow-staff.ipa", f"STAGING v0.1.11-rc.1 ccccccc → {STAGING}"),
                                 ("share", "11.42", "0.1.11")])

    def test_upload_requires_the_recorded_bytes(self):
        self.build("ipa")
        (self.output / "stayflow-staff.ipa").write_bytes(ipa_bytes("11.43", directory=self.directory.name))
        with self.assertRaisesRegex(ValueError, "differs"):
            self.upload(lambda *args: self.fail("upload of other bytes"), lambda *args: self.fail("asked for other bytes"))
        self.assertEqual(artifacts.testflight_state(self.fingerprints["ipa"]), "pending")

    def test_manifest_records_the_testflight_build_and_never_ships_the_signed_ipa(self):
        for name in artifacts.ARTIFACTS:
            self.build(name)
        receipt = self.upload()
        self.upload_aab()
        result = self.manifest()
        self.assertEqual(result["ipa"], {key: artifacts.find("ipa", self.fingerprints["ipa"])[key]
                                         for key in ("fingerprint", "sha256", "build_number")})
        self.assertEqual(result["testflight"], {"build_number": "11.42", "uploaded_at": receipt["uploaded_at"]})
        listing = artifacts.releases().listing("c" * 40)
        self.assertEqual(set(listing), {"manifest.json", "extension.zip"})  # no APK, signed IPA or AAB
        for changed in ({"sha": "e" * 40}, {"pwa_image": "elsewhere@sha256:" + "0" * 64}, {"extension": {"file": "extension.zip",
                        "sha256": "0" * 64}}, {"testflight": None}, {"ipa_warning": "both"}, {"ipa_warning": None}, {"ipa": None},
                        {"testflight": {"build_number": "11.41", "uploaded_at": "now"}}, {"ipa": {"file": "stayflow-staff.ipa"}}):
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                artifacts.validate_manifest({**result, **changed}, "c" * 40, "d" * 40, listing)
        with self.assertRaisesRegex(ValueError, "staging download"):
            artifacts.validate_manifest(result, "c" * 40, "d" * 40, {**listing, "stayflow-staff.ipa": result["ipa"]["sha256"]})

    def upload_aab(self, deliver=None, exists=None):
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.12"}
        with patch("artifacts.git", return_value=b"v0.1.12-rc.1\n"):
            return artifacts.upload_play(env, deliver or (lambda path, name: None), exists)

    def test_the_aab_record_carries_its_staging_version_code(self):
        record = self.build("aab")
        self.assertEqual(record["version_code"], "3294")
        self.assertEqual(artifacts.find("aab", self.fingerprints["aab"]), record)
        for broken in ("3294x", "", None, "03294", "2100000001", 3294):
            with self.subTest(code=broken), self.assertRaises(ValueError):
                artifacts.validate_record({**record, "version_code": broken}, "aab", self.fingerprints["aab"])

    def test_play_asks_the_store_then_uploads_a_missing_bundle_and_records_the_receipt(self):
        record = self.build("aab")
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "pending")
        asked, calls = [], []
        receipt = self.upload_aab(lambda path, name: calls.append((path.name, name)),
                                  lambda path, code: asked.append((path.name, code)) or False)
        self.assertEqual(asked, [("stayflow-staff.aab", "3294")])
        self.assertEqual(calls, [("stayflow-staff.aab", "STAGING v0.1.12-rc.1 ccccccc")])
        self.assertEqual((receipt["version_code"], receipt["sha256"], receipt["release_name"], receipt["source"]),
                         ("3294", record["sha256"], "STAGING v0.1.12-rc.1 ccccccc", "upload"))
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "uploaded")
        # The recorded delivery is skipped: neither the store nor the uploader is called again.
        self.assertEqual(self.upload_aab(lambda *args: self.fail("re-upload"), lambda *args: self.fail("asked again")), receipt)
        # The IPA's lane is untouched, and there is no attempt marker any more.
        self.assertEqual(artifacts.upload_state("ipa", self.fingerprints["ipa"]), "pending")
        self.assertTrue(any(path.endswith("/play-internal.json") for path in Gitea.content))
        self.assertFalse(any("attempt" in path for path in Gitea.content))

    def test_a_bundle_play_already_holds_is_recorded_without_uploading(self):
        self.build("aab")
        receipt = self.upload_aab(lambda *args: self.fail("upload of a delivered bundle"), lambda path, code: code == "3294")
        self.assertEqual((receipt["version_code"], receipt["source"]), ("3294", "store"))
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "uploaded")

    def test_a_rerun_recovers_from_a_failed_play_upload_and_from_a_lost_receipt_without_cleanup(self):
        for name in artifacts.ARTIFACTS:
            self.build(name)
        delivered = set()
        def exists(path, code):
            return code in delivered
        def offline(path, name):
            raise RuntimeError("upload_to_play_store step failed")
        with self.assertRaises(RuntimeError):
            self.upload_aab(offline, exists)
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "pending")
        def killed_after_upload(path, name):
            delivered.add("3294")
            raise RuntimeError("runner lost after Google Play accepted the bundle")
        with self.assertRaises(RuntimeError):
            self.upload_aab(killed_after_upload, exists)
        receipt = self.upload_aab(lambda *args: self.fail("duplicate upload"), exists)
        self.assertEqual((receipt["version_code"], receipt["source"]), ("3294", "store"))
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "uploaded")

    def test_a_play_that_cannot_answer_blocks_the_upload(self):
        self.build("aab")
        def unreachable(path, code):
            raise RuntimeError("Store API failed (HTTP 503, UNSPECIFIED)")
        with self.assertRaisesRegex(RuntimeError, "HTTP 503"):
            self.upload_aab(lambda *args: self.fail("upload while the store cannot answer"), unreachable)
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "pending")

    def test_missing_play_credentials_fail_before_the_store_is_asked(self):
        self.build("aab")
        def unready():
            raise ValueError("PLAY_SERVICE_ACCOUNT_JSON is required")
        publish = type(sys)("publish")
        publish.play, publish.play_ready = (lambda *args: self.fail("upload without credentials")), unready
        publish.play_has_build = lambda *args: self.fail("asked without credentials")
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.12"}
        with patch.dict(sys.modules, {"publish": publish}), patch("artifacts.git", return_value=b""), \
                self.assertRaisesRegex(ValueError, "PLAY_SERVICE_ACCOUNT_JSON"):
            artifacts.upload_play(env)
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "pending")

    def test_the_default_play_upload_asks_for_the_version_code_then_targets_internal_with_the_release_name(self):
        self.build("aab")
        calls = []
        publish = type(sys)("publish")
        publish.play, publish.play_ready = (lambda *args: calls.append(args)), (lambda: calls.append("ready"))
        publish.play_has_build = lambda code: calls.append(("exists", code)) or False
        env = {**os.environ, "EVENT": "push", "REF": "refs/heads/release/v0.1.12"}
        with patch.dict(sys.modules, {"publish": publish}), patch("artifacts.git", return_value=b"v0.1.12-rc.3\n"):
            artifacts.upload_play(env)
        self.assertEqual(calls, ["ready", ("exists", "3294"),
                                 (self.output / "stayflow-staff.aab", "internal", "STAGING v0.1.12-rc.3 ccccccc")])

    def test_play_upload_requires_the_recorded_bytes(self):
        self.build("aab")
        (self.output / "stayflow-staff.aab").write_bytes(b"another bundle")
        with self.assertRaisesRegex(ValueError, "differs"):
            self.upload_aab(lambda *args: self.fail("upload of other bytes"), lambda *args: self.fail("asked for other bytes"))
        self.assertEqual(artifacts.upload_state("aab", self.fingerprints["aab"]), "pending")

    def test_manifest_records_the_play_build_and_rejects_every_other_shape(self):
        for name in artifacts.ARTIFACTS:
            self.build(name)
        self.upload()
        receipt = self.upload_aab()
        result = self.manifest()
        self.assertEqual(result["aab"], {key: artifacts.find("aab", self.fingerprints["aab"])[key]
                                         for key in ("fingerprint", "sha256", "version_code")})
        self.assertEqual(result["play_internal"], {"version_code": "3294", "uploaded_at": receipt["uploaded_at"]})
        listing = artifacts.releases().listing("c" * 40)
        for changed in ({"play_internal": None}, {"aab_warning": "both"}, {"aab_warning": None}, {"aab": None},
                        {"play_internal": {"version_code": "3293", "uploaded_at": "now"}},
                        {"play_internal": {"version_code": "3294"}}, {"aab": {"file": "stayflow-staff.aab"}},
                        {"aab": {**result["aab"], "version_code": "1.5"}}, {"play_internal": None, "aab_warning": ""}):
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                artifacts.validate_manifest({**result, **changed}, "c" * 40, "d" * 40, listing)
        with self.assertRaisesRegex(ValueError, "signed AAB must not be a staging download"):
            artifacts.validate_manifest(result, "c" * 40, "d" * 40, {**listing, "stayflow-staff.aab": result["aab"]["sha256"]})


if __name__ == "__main__":
    unittest.main()
