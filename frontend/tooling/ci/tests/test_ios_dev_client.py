"""iOS dev client lane: inputs, ordering of prebuild, signing and upload, and cleanup, offline and without a Mac."""
import contextlib
import json
import os
from pathlib import Path
import plistlib
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "dev-client"))
import ios_dev_client as lane  # noqa: E402

SHA = "0123456789abcdef0123456789abcdef01234567"
ENV = {"RUN_NUMBER": "73", "REF": "refs/heads/feature/ios-camera", "PATH": os.environ["PATH"]}


class InputTests(unittest.TestCase):
    def test_the_build_number_is_the_run_number(self):
        self.assertEqual(lane.build_number({"RUN_NUMBER": "1"}), "1")
        self.assertEqual(lane.build_number({"RUN_NUMBER": "123456789"}), "123456789")
        for value in (None, "", "0", "01", "-3", "4.2", "12 ", "1234567890", "abc"):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "RUN_NUMBER"):
                lane.build_number({} if value is None else {"RUN_NUMBER": value})

    def test_the_changelog_names_the_branch_and_the_short_commit(self):
        self.assertEqual(lane.changelog(ENV, SHA), "DEV feature/ios-camera 0123456")
        self.assertEqual(lane.changelog({"REF": "refs/tags/v0.1.14-rc.2"}, SHA), "DEV v0.1.14-rc.2 0123456")
        for ref in ("", "feature/x", "refs/pull/3/head", "refs/heads/a b", "refs/heads/", "refs/heads/x;y"):
            with self.subTest(ref=ref), self.assertRaisesRegex(ValueError, "REF"):
                lane.changelog({"REF": ref}, SHA)
        for sha in ("", "abc123", SHA.upper()):
            with self.subTest(sha=sha), self.assertRaisesRegex(ValueError, "checked-out commit"):
                lane.changelog(ENV, sha)

    def test_the_tools_never_see_apple_or_firebase_files_and_never_bundle_javascript(self):
        secrets = {name: "secret" for name in (*lane.HIDDEN, *lane.NO_FIREBASE)}
        env = lane.tool_env({**ENV, **secrets, "IOS_TEAM_ID": "TEAM", "ASC_KEY_ID": "KEY"})
        for name in secrets:
            self.assertNotIn(name, env)
        self.assertEqual((env["IOS_TEAM_ID"], env["ASC_KEY_ID"]), ("TEAM", "KEY"))
        self.assertEqual(env["STAYFLOW_IOS_DEV_CLIENT"], "1")
        # Debug device builds bundle JavaScript and write the runner's IP unless told not to; the client loads from Metro.
        self.assertEqual((env["SKIP_BUNDLING"], env["SKIP_BUNDLING_METRO_IP"]), ("1", "1"))
        self.assertTrue(Path(env["NODE_BINARY"]).is_file())

    def test_the_lane_signs_the_dev_app_from_the_dev_secret_only(self):
        self.assertEqual((lane.BUNDLE, lane.PROFILE_SECRET, lane.CONFIGURATION), ("com.diid.stayflow.dev", "IOS_DEV_PROFILE_BASE64", "Debug"))
        self.assertIn("IOS_PROFILE_BASE64", lane.HIDDEN)
        self.assertIn(lane.PROFILE_SECRET, lane.HIDDEN)


class ProjectTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.mobile = Path(self.folder.name)
        (self.mobile / "app.json").write_text(json.dumps({"expo": {"version": "0.1.14"}}))
        patcher = patch.object(lane, "MOBILE", self.mobile)
        patcher.start()
        self.addCleanup(patcher.stop)

    def generate(self, info, extra=()):
        def prebuild(command, cwd, env, timeout):
            self.assertEqual(command[-4:], ["--platform", "ios", "--no-install", "--clean"][-4:])
            self.assertEqual((cwd, env["STAYFLOW_IOS_DEV_CLIENT"]), (self.mobile, "1"))
            project = self.mobile / "ios" / lane.PROJECT
            project.mkdir(parents=True)
            (project / "Info.plist").write_bytes(plistlib.dumps(info))
            for name in extra:
                (self.mobile / "ios" / name).parent.mkdir(parents=True, exist_ok=True)
                (self.mobile / "ios" / name).write_text("x")
            return MagicMock(returncode=0)
        return patch.object(lane.subprocess, "run", side_effect=prebuild)

    def test_prebuild_sets_the_run_number_and_keeps_the_app_version(self):
        info = {"CFBundleShortVersionString": "0.1.14", "CFBundleVersion": "15", "NSAppTransportSecurity": {"NSAllowsArbitraryLoads": True}}
        with self.generate(info):
            lane.prebuild({"STAYFLOW_IOS_DEV_CLIENT": "1"}, "73")
        written = plistlib.loads((self.mobile / "ios" / lane.PROJECT / "Info.plist").read_bytes())
        self.assertEqual((written["CFBundleVersion"], written["CFBundleShortVersionString"]), ("73", "0.1.14"))

    def test_prebuild_refuses_a_project_that_is_not_the_dev_variant(self):
        for info, extra, error in (({"CFBundleVersion": "15"}, (), "plain HTTP"),
                                   ({"NSAppTransportSecurity": {"NSAllowsArbitraryLoads": True}}, ("StayFlowDev/GoogleService-Info.plist",), "Firebase")):
            with self.subTest(error=error), self.generate(info, extra), self.assertRaisesRegex(ValueError, error):
                lane.prebuild({"STAYFLOW_IOS_DEV_CLIENT": "1"}, "73")
            for leftover in (self.mobile / "ios").glob("*"):
                import shutil
                shutil.rmtree(leftover)

    def test_a_failed_prebuild_is_a_red_step_with_its_exit_code(self):
        with patch.object(lane.subprocess, "run", return_value=MagicMock(returncode=1)), self.assertRaisesRegex(RuntimeError, "prebuild failed \\(exit 1\\)"):
            lane.prebuild({}, "73")


class BuildTests(unittest.TestCase):
    """The whole lane with the store, the signing code and Expo replaced by recorders; Darwin is faked, the order is real."""

    def setUp(self):
        self.calls = []
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.mobile = Path(folder.name)
        (self.mobile / "app.json").write_text(json.dumps({"expo": {"version": "0.1.14"}}))
        self.store, self.signing = MagicMock(), MagicMock()
        self.store.testflight_ready.side_effect = lambda: self.calls.append("ready")
        self.store.testflight_has_build.side_effect = lambda *args: self.calls.append(("has_build", args)) or self.delivered
        self.store.testflight.side_effect = lambda *args: self.calls.append(("upload", args))
        self.store.testflight_share.side_effect = lambda *args, **kwargs: self.calls.append(("share", args, kwargs))
        @contextlib.contextmanager
        def ios_signing(private, bundle, secret):
            self.calls.append(("sign", bundle, secret))
            yield {"team": "TEAM"}
        self.signing.ios_signing = ios_signing
        self.signing.export_ios.side_effect = lambda *args: self.calls.append(("export", args)) or Path("/ipa/stayflow-dev.ipa")
        self.delivered = False
        for patcher in (patch.object(lane, "MOBILE", self.mobile), patch.object(lane.platform, "system", return_value="Darwin"),
                        patch.object(lane, "distribution", side_effect=lambda name: self.store if name == "publish" else self.signing),
                        patch.object(lane, "prebuild", side_effect=lambda env, number: self.calls.append(("prebuild", env, number)))):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_it_checks_the_store_builds_signs_the_dev_app_uploads_and_shares(self):
        lane.build(ENV, SHA)
        self.assertEqual([call if isinstance(call, str) else call[0] for call in self.calls],
                         ["ready", "has_build", "prebuild", "sign", "export", "upload", "share"])
        calls = {call[0]: call for call in self.calls if not isinstance(call, str)}
        self.assertEqual(calls["has_build"][1], ("73", "0.1.14", "com.diid.stayflow.dev"))
        self.assertEqual(calls["prebuild"][2], "73")
        self.assertEqual(calls["sign"][1:], ("com.diid.stayflow.dev", "IOS_DEV_PROFILE_BASE64"))
        source, output, expected, env, signing, name, xcargs, bundle, configuration, project = calls["export"][1]
        self.assertEqual(xcargs, "-jobs 4")
        self.assertEqual((source, expected, name, bundle, configuration, project),
                         (self.mobile, {"version": "0.1.14", "build": "73"}, "stayflow-dev.ipa", "com.diid.stayflow.dev", "Debug", "StayFlowDev"))
        self.assertEqual((env["SKIP_BUNDLING"], env["STAYFLOW_IOS_DEV_CLIENT"]), ("1", "1"))
        self.assertEqual(calls["upload"][1], (Path("/ipa/stayflow-dev.ipa"), "DEV feature/ios-camera 0123456", "com.diid.stayflow.dev"))
        self.assertEqual(calls["share"][1:], (("73", "0.1.14"), {"bundle": "com.diid.stayflow.dev"}))

    def test_a_delivered_build_is_only_shared_again(self):
        self.delivered = True
        lane.build(ENV, SHA)
        self.assertEqual([call if isinstance(call, str) else call[0] for call in self.calls], ["ready", "has_build", "share"])

    def test_nothing_is_built_without_the_store_credentials_or_a_valid_run(self):
        self.store.testflight_ready.side_effect = ValueError("Missing configuration: ASC_PRIVATE_KEY")
        with self.assertRaisesRegex(ValueError, "ASC_PRIVATE_KEY"):
            lane.build(ENV, SHA)
        self.assertEqual(self.calls, [])
        for env in ({**ENV, "RUN_NUMBER": "x"}, {**ENV, "REF": ""}):
            with self.assertRaises(ValueError):
                lane.build(env, SHA)
        self.assertEqual(self.calls, [])

    def test_a_store_that_is_still_processing_stops_the_run_before_any_build(self):
        self.store.testflight_has_build.side_effect = RuntimeError("TestFlight build 73 is still processing at Apple; rerun this job later")
        with self.assertRaisesRegex(RuntimeError, "still processing"):
            lane.build(ENV, SHA)
        self.assertNotIn("prebuild", [call[0] for call in self.calls if not isinstance(call, str)])

    def test_it_refuses_to_run_off_macos_before_touching_anything(self):
        with patch.object(lane.platform, "system", return_value="Linux"), self.assertRaisesRegex(ValueError, "requires macOS"):
            lane.build(ENV, SHA)
        self.assertEqual(self.calls, [])


class CleanupTests(unittest.TestCase):
    def test_it_removes_the_native_project_and_only_its_own_private_folders(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as temporary:
            mobile, temp = Path(root), Path(temporary)
            (mobile / "ios" / "StayFlowDev").mkdir(parents=True)
            (mobile / "package.json").write_text("{}")
            leftover, other = temp / (lane.TEMPORARY_PREFIX + "abc"), temp / "stayflow-distribution-signing-abc"
            for folder in (leftover, other):
                folder.mkdir()
                (folder / "distribution.p12").write_text("x")
            with patch.object(lane, "MOBILE", mobile), patch.object(lane.tempfile, "gettempdir", return_value=str(temp)):
                lane.cleanup()
                lane.cleanup()
            self.assertFalse((mobile / "ios").exists())
            self.assertTrue((mobile / "package.json").exists())
            self.assertFalse(leftover.exists())
            self.assertTrue(other.exists())


if __name__ == "__main__":
    unittest.main()
