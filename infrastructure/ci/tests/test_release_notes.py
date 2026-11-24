"""Store release notes ("What's New"): one file per version, validated before any store is asked."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib import release_notes  # noqa: E402


class ReleaseNoteTests(unittest.TestCase):
    """The App Store "What's New" of a release: one file per version, validated before any store is asked."""
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.directory=Path(self.folder.name)

    def write(self, text, name='0.1.13.txt'):
        (self.directory/name).write_bytes(text if isinstance(text,bytes) else text.encode())

    def test_the_note_is_the_trimmed_text_of_the_version_file_with_unix_line_ends(self):
        self.write('\n  Sửa lỗi đặt phòng.\r\n\r\nThêm màn hình mới.  \n\n')
        self.assertEqual(release_notes.release_note('0.1.13',self.directory),'Sửa lỗi đặt phòng.\n\nThêm màn hình mới.')

    def test_the_default_folder_is_the_one_documented_in_the_repository(self):
        self.assertEqual(release_notes.RELEASE_NOTES,Path(__file__).resolve().parents[2]/'deployment/distribution/release-notes')
        with self.assertRaisesRegex(ValueError,r'infrastructure/deployment/distribution/release-notes/0\.0\.1\.txt'):
            release_notes.release_note('0.0.1')

    def test_a_missing_note_names_the_file_to_write(self):
        with self.assertRaisesRegex(ValueError,r'release-notes/0\.1\.13\.txt'):
            release_notes.release_note('0.1.13',self.directory)

    def test_an_empty_or_blank_note_is_refused(self):
        for text in ('',' \n\r\n\t '):
            with self.subTest(text=text):
                self.write(text)
                with self.assertRaisesRegex(ValueError,'empty'): release_notes.release_note('0.1.13',self.directory)

    def test_apples_4000_character_limit_counts_characters_not_bytes(self):
        self.write('ệ'*4000)
        self.assertEqual(len(release_notes.release_note('0.1.13',self.directory)),4000)
        self.write('ệ'*4001)
        with self.assertRaisesRegex(ValueError,'4000'): release_notes.release_note('0.1.13',self.directory)

    def test_control_characters_and_non_utf8_are_refused_but_tabs_and_newlines_are_text(self):
        self.write('một\thai\nba')
        self.assertEqual(release_notes.release_note('0.1.13',self.directory),'một\thai\nba')
        for broken in ('a\x00b','a\x1bb','a\x7fb',b'\xff\xfe'):
            with self.subTest(broken=broken):
                self.write(broken)
                with self.assertRaises(ValueError): release_notes.release_note('0.1.13',self.directory)

    def test_only_a_numeric_version_names_a_file(self):
        for broken in ('../0.1.13','0.1','v0.1.13','0.1.13/../x',''):
            with self.subTest(version=broken), self.assertRaises(ValueError):
                release_notes.release_note(broken,self.directory)


if __name__ == "__main__":
    unittest.main()
