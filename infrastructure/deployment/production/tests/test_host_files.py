"""CD ships production/ to the host: what it ships must never reach into the other deployment folders."""
from pathlib import Path
import re
import unittest

PRODUCTION = Path(__file__).resolve().parents[1]
# Run by CI runners or by the repository tests, never on the host (seal.py imports distribution/ and needs git).
NOT_SHIPPED = (PRODUCTION / "tests", PRODUCTION / "seal.py")
OTHER_FOLDER = re.compile(r"(?:deployment/|\.\./)(?:development|staging|distribution|tests)\b")


class HostFilesTests(unittest.TestCase):
    def test_shipped_files_do_not_reference_other_deployment_folders(self):
        shipped = [path for path in PRODUCTION.rglob("*") if path.is_file() and path.suffix != ".md"
                   and not any(path == skip or skip in path.parents for skip in NOT_SHIPPED)]
        self.assertGreater(len(shipped), 20)
        for path in shipped:
            with self.subTest(file=path.relative_to(PRODUCTION).as_posix()):
                self.assertIsNone(OTHER_FOLDER.search(path.read_text(errors="replace")))


if __name__ == "__main__":
    unittest.main()
