"""Regressions for silently lost test coverage and dependencies in the fast tier."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from portfolio import inventory


class PortfolioTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.write("DomainTest", "")
        self.write("ApiTest", '@Tag("integration")')
        self.write("SchemaTest", '@Tag("migration")')

    def write(self, name, annotations, body=""):
        path = self.root / "src/test/kotlin" / f"{name}.kt"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f'package example\n{annotations}\nclass {name} {{ @Test fun case() {{ {body} }} }}')

    def test_new_class_is_included_without_a_handwritten_allowlist(self):
        self.write("NewTest", "")
        self.assertEqual(inventory(self.root)["small"], ["example.DomainTest", "example.NewTest"])

    def test_unknown_or_conflicting_tag_cannot_hide_a_test(self):
        for annotation in ('@Tag("intergation")', '@Tag("integration") @Tag("live")'):
            self.write("ApiTest", annotation)
            with self.assertRaises(ValueError):
                inventory(self.root)

    def test_database_condition_cannot_be_silently_skipped_in_small_suite(self):
        self.write("NewTest", "", 'System.getenv("AUTH_TEST_DATABASE_URL")')
        with self.assertRaises(ValueError):
            inventory(self.root)

    def test_untagged_spring_context_tests_cannot_run_as_small(self):
        for annotation in ("@SpringBootTest", "@WebMvcTest(controllers = [Probe::class])", "@DataJpaTest", "@JdbcTest",
                           "@org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest", "@AutoConfigureMockMvc",
                           "@ExtendWith(SpringExtension::class)"):
            self.write("SliceTest", annotation)
            with self.assertRaises(ValueError, msg=annotation):
                inventory(self.root)
            self.write("SliceTest", f'@Tag("integration") {annotation}')
            self.assertIn("example.SliceTest", inventory(self.root)["integration"])
            (self.root / "src/test/kotlin/SliceTest.kt").unlink()

    def test_junit_annotations_and_labels_are_not_spring_tests(self):
        self.write("PlainTest", "@ParameterizedTest", "this@PlainTest.hashCode()")
        self.assertIn("example.PlainTest", inventory(self.root)["small"])

    def test_architecture_checks_belong_to_small_tier(self):
        self.write("BoundaryTest", '@Tag("architecture")')
        result = inventory(self.root)
        self.assertIn("example.BoundaryTest", result["small"])
        all_classes = [name for group in result.values() for name in group]
        self.assertEqual(len(all_classes), len(set(all_classes)))


if __name__ == "__main__":
    unittest.main()
