"""Impact selection must widen on uncertainty and preserve independent release proof."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from impact import BUSINESS, catalog, full_selection, select_impact
from plan import select
from policy import APPS


class ImpactTests(unittest.TestCase):
    def test_backend_test_code_has_no_frontend_runtime_effect(self):
        for path in ("backend/src/test/kotlin/com/example/BookingTest.kt", "backend/src/test/java/OtherTest.java"):
            selection = select_impact([path])
            self.assertEqual(selection["apps"], [])
            self.assertFalse(selection["native"])
        self.assertEqual(select_impact(["backend/src/test/resources/application.yml"])["apps"], list(APPS))

    def test_known_backend_context_keeps_all_business_consumers_and_native(self):
        selection = select_impact(["backend/src/main/kotlin/com/diid/stayflow/booking/application/Update.kt"])
        self.assertEqual(selection["apps"], list(BUSINESS))
        self.assertTrue(selection["native"])
        self.assertIn("service-checkin", selection["lanes"])
        for context in ("shared", "authentication", "authorization", "configuration", "support", "new-context"):
            self.assertEqual(select_impact([f"backend/src/main/kotlin/com/diid/stayflow/{context}/Type.kt"])["apps"], list(APPS))
        self.assertEqual(select_impact(["backend/src/main/resources/db/migration/V1.sql"])["apps"], list(APPS))

    def test_registered_boundary_test_targets_exact_owning_lane(self):
        path = "frontend/tooling/verification/finance-browser.test.mjs"
        result = select_impact([path], source_sha="head", base_sha="base")
        self.assertEqual(result["apps"], ["console"])
        self.assertEqual(result["lanes"], {"small": None, "component-console": [path.removeprefix("frontend/")]})
        self.assertFalse(result["native"])
        self.assertEqual((result["sourceSha"], result["baseSha"]), ("head", "base"))

    def test_release_only_test_activates_owning_app_full_suite(self):
        path = "frontend/tooling/verification/pwa-live.test.ts"
        result = select_impact([path])
        self.assertEqual(result["apps"], ["pwa"])
        self.assertEqual(result["mode"], "full")
        with patch("plan.git", side_effect=[b"base", (path + "\0").encode(), b"", b""]):
            plan = select({"EVENT": "pull_request", "BASE": "develop", "SOURCE_SHA": "head", "BASE_SHA": "base"})
        self.assertEqual(plan["suite"], "full")

    def test_small_test_change_uses_small_lane_and_does_not_activate_native(self):
        result = select_impact(["frontend/app/mobile/src/entities/example.test.ts"])
        self.assertEqual(result["apps"], ["mobile"])
        self.assertEqual(result["lanes"], {"small": None})
        self.assertFalse(result["native"])

    def test_new_deleted_unknown_test_widen_instead_of_disappearing(self):
        path = "frontend/tooling/verification/finance-browser.test.mjs"
        for options in ({"added": [path]}, {"deleted": [path]}):
            result = select_impact([path], **options)
            self.assertEqual(result["apps"], list(APPS))
            self.assertIsNone(result["lanes"]["component-console"])
        self.assertEqual(select_impact(["frontend/tooling/verification/new-browser.test.mjs"])["apps"], list(APPS))
        small = "frontend/app/mobile/src/new.test.ts"
        result = select_impact([small], added=[small])
        self.assertTrue(result["native"])
        self.assertIn("service-mobile", result["lanes"])

    def test_known_feature_runs_mapped_ui_and_live_boundaries(self):
        result = select_impact(["frontend/app/console/src/widgets/cash-book-panel/ui/cash-book-panel.tsx"])
        self.assertEqual(result["apps"], ["console"])
        self.assertIn("tooling/verification/finance-browser.test.mjs", result["lanes"]["component-console"])
        self.assertIn("service-core", result["lanes"])
        self.assertIn("journey-console", result["lanes"])
        self.assertNotIn("component-pwa", result["lanes"])

    def test_shared_chat_consumers_keep_checkout_coverage(self):
        pwa = select_impact(["frontend/app/pwa/src/widgets/guest-requests/ui/conversation.tsx"])
        self.assertIn("tooling/verification/pwa-checkout-chat-browser.test.mjs", pwa["lanes"]["component-pwa"])
        booking = select_impact(["frontend/app/extension/src/pages/group-arrival/ui/group-arrival-page.tsx"])
        self.assertIn("tooling/verification/checkout-chat-extension-browser.test.mjs", booking["lanes"]["component-extension"])

    def test_unknown_path_widens_app_and_shared_ui_widens_consumers(self):
        result = select_impact(["frontend/app/pwa/src/new-feature/view.tsx"])
        self.assertEqual(result["apps"], ["pwa"])
        self.assertIsNone(result["lanes"]["component-pwa"])
        result = select_impact(["frontend/packages/ui/src/button.tsx"])
        self.assertEqual(result["apps"], list(APPS))
        self.assertTrue(result["native"])

    def test_union_never_narrows_a_full_lane(self):
        result = select_impact(["frontend/app/console/src/app/unknown.tsx", "frontend/tooling/verification/finance-browser.test.mjs"])
        self.assertIsNone(result["lanes"]["component-console"])

    def test_mapping_targets_real_canonical_suite_files(self):
        import json
        rules = json.loads(Path(__file__).resolve().parents[1].joinpath("impact-rules.json").read_text())
        for rule in rules:
            result = select_impact([rule["prefixes"][0] + "ui/view.tsx"])
            self.assertEqual(result["apps"], rule["apps"])
            for lane in result["lanes"]:
                if lane != "small":
                    self.assertTrue(set(catalog()[lane]["apps"]) & set(result["apps"]))

    def test_manual_release_and_missing_history_remain_full(self):
        cases = [
            {"EVENT": "workflow_dispatch", "REF": "refs/heads/feat/test"},
            {"EVENT": "push", "REF": "refs/heads/release/v1"},
            {"EVENT": "pull_request", "BASE": "release/v1", "HEAD": "develop", "REPOSITORY": "owner/repo",
             "HEAD_REPOSITORY": "owner/repo"},
            {"EVENT": "pull_request", "BASE": "develop"},
        ]
        for env in cases:
            result = select(env)
            self.assertEqual(result["apps"], list(APPS))
            self.assertEqual(result["suite"], "full")
            self.assertEqual(result["selection"]["mode"], "full")

    def test_plan_supplies_deleted_and_added_paths(self):
        path = "frontend/tooling/verification/finance-browser.test.mjs"
        with patch("plan.git", side_effect=[b"base", (path + "\0").encode(), b"", (path + "\0").encode()]) as commands:
            result = select({"EVENT": "pull_request", "BASE": "develop", "SOURCE_SHA": "head", "BASE_SHA": "base"})
        self.assertEqual(result["apps"], list(APPS))
        self.assertEqual(result["selection"]["baseSha"], "base")
        for call in commands.call_args_list[1:]:
            self.assertIn("--no-renames", call.args)  # Moves must cover both old and new consumers.
