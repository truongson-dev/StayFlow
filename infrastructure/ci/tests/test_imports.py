"""One home and one import mechanism for shared CI code: no reaching into another lane's folder, no cycles."""
import ast
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[3]
LANES = ("backend/ci", "frontend/tooling/ci", "infrastructure/ci/runner", "infrastructure/deployment")
IDIOM = re.compile(r'sys\.path\.insert\(0, str\(.*"infrastructure/ci"\)\)')


def sources(*folders):
    for folder in folders:
        for path in sorted((ROOT / folder).rglob("*.py")):
            if "tests" not in path.relative_to(ROOT).parts and "node_modules" not in path.parts:
                yield path


def imports(path):
    """(module, line) of every import of a file; a relative import is named by its dots."""
    for node in ast.walk(ast.parse(path.read_text())):
        if isinstance(node, ast.Import):
            for alias in node.names:
                yield alias.name, node.lineno
        elif isinstance(node, ast.ImportFrom):
            yield "." * node.level + (node.module or ""), node.lineno


class ImportTests(unittest.TestCase):
    def test_every_user_of_lib_names_it_with_the_one_path_idiom(self):
        users = [path for path in sources(*LANES) if any(name == "lib" or name.startswith("lib.") for name, _ in imports(path))]
        # Some jobs check out only part of the tree (branch-policy), so the folders may be partly absent.
        self.assertTrue(users or not (ROOT / "frontend/tooling/ci").exists())
        for path in users:
            with self.subTest(file=str(path.relative_to(ROOT))):
                self.assertRegex(path.read_text(), IDIOM)

    def test_lib_imports_only_the_standard_library_and_itself(self):
        standard = {"base64", "datetime", "hashlib", "json", "os", "pathlib", "re", "subprocess", "urllib", "tempfile", "time",
                    "shutil", "sys"}
        for path in sources("infrastructure/ci/lib"):
            for name, line in imports(path):
                with self.subTest(file=path.name, line=line):
                    self.assertTrue(name.startswith(".") or name.split(".")[0] in standard, name)
            self.assertNotIn("sys.path", path.read_text(), path.name)

    def test_no_lane_reaches_into_another_lanes_folder_by_path(self):
        # backend/ci is the one lane the others used to borrow from; shared code lives in lib now.
        allowed = {"infrastructure/deployment/staging/find-evidence.py"}  # runs the TAG's own backend/ci
        for path in sources("frontend/tooling/ci", "infrastructure/ci/runner", "infrastructure/deployment", "infrastructure/ci/lib"):
            relative = str(path.relative_to(ROOT))
            if relative not in allowed:
                with self.subTest(file=relative):
                    self.assertNotRegex(path.read_text(), r'sys\.path[^\n]*backend/ci')

    def test_distribution_and_production_do_not_import_each_other(self):
        for folder, other in (("infrastructure/deployment/distribution", "seal"), ("infrastructure/deployment/production", "core")):
            for path in sources(folder):
                for name, line in imports(path):
                    with self.subTest(file=path.name, line=line):
                        self.assertNotEqual(name.split(".")[0], other)
                self.assertNotIn("deployment/production" if "distribution" in folder else "deployment/distribution",
                                 "\n".join(row for row in path.read_text().splitlines() if "sys.path" in row))

    def test_no_lane_is_imported_by_the_distribution_folder(self):
        for path in sources("infrastructure/deployment/distribution"):
            self.assertNotRegex(path.read_text(), r'sys\.path[^\n]*(frontend|backend)')


if __name__ == "__main__":
    unittest.main()
