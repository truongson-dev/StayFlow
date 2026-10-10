"""Impacted selection must over-select on uncertainty, never hide new or deleted dependencies."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import impact
import test as runner


def main(context, references=()):
    return f"package com.diid.stayflow.{context}\n" + "\n".join(
        f"import com.diid.stayflow.{other}.Port" for other in references)


def fixture():
    files = {impact.MAIN + context + "/Service.kt": main(context, dependencies)
             for context, dependencies in [("guest", []), ("booking", ["guest"]),
                                            ("billing", ["booking"]), ("inventory", [])]}
    catalog = {"integration": []}
    for context in ["guest", "booking", "billing", "inventory"]:
        name = f"com.diid.stayflow.{context}.IntegrationTest"
        files[impact.TEST + context + "/IntegrationTest.kt"] = main(context) + "\nclass IntegrationTest"
        catalog["integration"].append(name)
    return files, catalog


class ImpactTests(unittest.TestCase):
    def setUp(self):
        self.files, self.catalog = fixture()

    def select(self, paths, before=None, after=None):
        return impact.select(paths, before or self.files, after or self.files, self.catalog)

    def test_reverse_transitive_closure_keeps_dependants_not_unrelated_context(self):
        result = self.select([impact.MAIN + "guest/Service.kt"])
        self.assertEqual(result["contexts"], ["billing", "booking", "guest"])
        self.assertEqual(len(result["integration"]), 3)

    def test_deleted_import_or_file_uses_previous_graph(self):
        after = dict(self.files)
        after[impact.MAIN + "booking/Service.kt"] = main("booking")
        result = self.select([impact.MAIN + "guest/Service.kt", impact.MAIN + "booking/Service.kt"], after=after)
        self.assertIn("billing", result["contexts"])
        del after[impact.MAIN + "guest/Service.kt"]
        result = self.select([impact.MAIN + "guest/Service.kt"], after=after)
        self.assertIn("billing", result["contexts"])

    def test_test_only_and_new_test_are_never_omitted(self):
        result = self.select([impact.TEST + "inventory/IntegrationTest.kt"])
        self.assertEqual(result["integration"], ["com.diid.stayflow.inventory.IntegrationTest"])
        after = dict(self.files)
        path = impact.TEST + "inventory/NewIntegrationTest.kt"
        after[path] = main("inventory") + "\nclass NewIntegrationTest"
        self.catalog["integration"].append("com.diid.stayflow.inventory.NewIntegrationTest")
        result = self.select([path], after=after)
        self.assertIn("com.diid.stayflow.inventory.NewIntegrationTest", result["integration"])

    def test_test_helper_dependency_and_fully_qualified_references_expand_closure(self):
        files = dict(self.files)
        files[impact.TEST + "inventory/Fixture.kt"] = main("inventory") + "\nval type = com.diid.stayflow.guest.Port()"
        result = self.select([impact.MAIN + "guest/Service.kt"], after=files)
        self.assertIn("inventory", result["contexts"])

    def test_http_cross_context_suites_always_run(self):
        files = dict(self.files)
        files[impact.TEST + "inventory/IntegrationTest.kt"] += "\nval client: MockMvc"
        result = self.select([impact.MAIN + "guest/Service.kt"], after=files)
        self.assertIn("com.diid.stayflow.inventory.IntegrationTest", result["alwaysIntegration"])

    def test_bundle_identifier_is_not_a_context_type_reference(self):
        files = dict(self.files)
        files[impact.MAIN + "guest/Service.kt"] += '\nval bundle = "com.diid.stayflow.voip"'
        self.assertEqual(self.select([impact.MAIN + "guest/Service.kt"], after=files)["mode"], "impacted")

    def test_schema_shared_configuration_build_and_unknown_changes_run_full(self):
        for path in ["backend/pom.xml", "backend/src/main/resources/db/migration/V1.sql",
                     impact.MAIN + "shared/bootstrap/App.kt", "backend/ci/test.py", "unknown.txt",
                     impact.MAIN + "unresolved/New.kt"]:
            with self.subTest(path=path):
                result = self.select([path])
                self.assertEqual(result["mode"], "full")
                self.assertEqual(set(result["integration"]), set(self.catalog["integration"]))

    def test_unknown_reference_and_unmapped_inventory_run_full(self):
        files = dict(self.files)
        files[impact.MAIN + "guest/Service.kt"] = main("guest", ["unresolved"])
        self.assertEqual(self.select([impact.MAIN + "guest/Service.kt"], after=files)["mode"], "full")
        self.catalog["integration"].append("com.diid.stayflow.inventory.Missing")
        self.assertEqual(self.select([impact.MAIN + "guest/Service.kt"])["mode"], "full")

    def test_manual_push_and_release_target_pr_always_full(self):
        for event, base in [("workflow_dispatch", "develop"), ("push", "release/0.1.8"),
                            ("pull_request", "release/0.1.8"), ("pull_request", "main")]:
            with self.subTest(event=event, base=base), patch.object(impact, "snapshot") as snapshot:
                result = impact.selection(Path("."), self.catalog, {"CI_EVENT": event, "CI_BASE_REF": base})
                self.assertEqual(result["mode"], "full")
                snapshot.assert_not_called()

    def test_missing_history_falls_back_full(self):
        result = impact.selection(Path("."), self.catalog,
                                  {"CI_EVENT": "pull_request", "CI_SOURCE_SHA": "a" * 40, "BASE_SHA": "b" * 40})
        self.assertEqual(result["mode"], "full")

    def test_real_git_deleted_file_and_merge_base_are_resolved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True, stderr=subprocess.DEVNULL).strip()
            git("init", "-q")
            git("config", "user.name", "Fixture")
            git("config", "user.email", "fixture@example.test")
            for path, text in self.files.items():
                file = root / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(text)
            git("add", ".")
            git("commit", "-qm", "base")
            base = git("rev-parse", "HEAD")
            (root / (impact.MAIN + "guest/Service.kt")).unlink()
            git("add", "-A")
            git("commit", "-qm", "remove source")
            head = git("rev-parse", "HEAD")
            result = impact.selection(root, self.catalog, {"CI_EVENT": "pull_request", "CI_SOURCE_SHA": head, "BASE_SHA": base})
            self.assertEqual(result["mode"], "impacted")
            self.assertEqual(result["mergeBase"], base)
            self.assertEqual(result["contexts"], ["billing", "booking", "guest"])

    def test_selected_shards_are_nonempty_disjoint_and_complete(self):
        selected = self.catalog["integration"][:2]
        groups = runner.shards(Path("unused"), 2, selected)
        self.assertTrue(all(groups))
        self.assertEqual(sorted(name for group in groups for name in group), sorted(selected))

    def test_report_reader_rejects_empty_unknown_duplicate_and_incomplete_full(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "impact.json"
            for values, mode in [([], "impacted"), (["missing"], "impacted"),
                                  ([self.catalog["integration"][0]] * 2, "impacted"),
                                  ([self.catalog["integration"][0]], "full")]:
                path.write_text(json.dumps({"mode": mode, "integration": values, "inventoryIntegration": sorted(self.catalog["integration"])}))
                with self.subTest(values=values, mode=mode), self.assertRaises(ValueError):
                    runner.read_selection(path, self.catalog)
            path.write_text(json.dumps({"mode": "impacted", "integration": self.catalog["integration"][:1], "inventoryIntegration": sorted(self.catalog["integration"])}))
            self.assertEqual(runner.read_selection(path, self.catalog), self.catalog["integration"][:1])
            self.catalog["integration"].append("com.diid.stayflow.inventory.NewTest")
            with self.assertRaisesRegex(ValueError, "inventory changed"):
                runner.read_selection(path, self.catalog)


if __name__ == "__main__":
    unittest.main()
