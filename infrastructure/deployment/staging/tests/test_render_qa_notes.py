"""render-qa-notes.py: the QA list Markdown subset becomes escaped HTML for the staging index."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "render-qa-notes.py"
SPEC = importlib.util.spec_from_file_location("render_qa_notes", SCRIPT)
qa = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(qa)


class RenderQaNotes(unittest.TestCase):
    def test_headings_paragraphs_and_inline_marks(self):
        self.assertEqual(
            qa.render("## Console\n### Đặt phòng\nMở **Đặt phòng** và nhập `BILLING_X`\nrồi lưu.\n"),
            "<h2>Console</h2>\n<h3>Đặt phòng</h3>\n<p>Mở <b>Đặt phòng</b> và nhập <code>BILLING_X</code> rồi lưu.</p>\n")

    def test_every_character_of_text_is_escaped(self):
        html = qa.render('## <img src=x onerror=alert(1)>\nA & "B" <script>x</script>\n- `<b>`\n')
        self.assertNotIn("<img", html)
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;img src=x onerror=alert(1)&gt;", html)
        self.assertIn("A &amp; &quot;B&quot; &lt;script&gt;x&lt;/script&gt;", html)
        self.assertIn("<code>&lt;b&gt;</code>", html)

    def test_only_http_and_relative_links_become_links(self):
        html = qa.render("[PR](https://git.example/pulls/1?a=1&b=2) [index](./) [x](javascript:alert(1)) [y](data:text/html,1)\n")
        self.assertIn('<a href="https://git.example/pulls/1?a=1&amp;b=2">PR</a>', html)
        self.assertIn('<a href="./">index</a>', html)
        self.assertNotIn('href="javascript', html)
        self.assertNotIn('href="data', html)

    def test_checklist_with_nested_steps_and_continuation(self):
        self.assertEqual(
            qa.render("- [ ] Thu tiền\n  1. Mở folio\n  2. Bấm **Thu**\n- [x] Đã kiểm\n  ghi chú thêm\n"),
            '<ul class="checks"><li>\n<label><input type="checkbox"><span>Thu tiền</span></label>\n'
            "<ol><li>\nMở folio\n</li><li>\nBấm <b>Thu</b>\n</li></ol>\n</li><li>\n"
            '<label><input type="checkbox" checked><span>Đã kiểm</span></label>\n ghi chú thêm\n</li></ul>\n')

    def test_a_blank_line_or_another_list_kind_closes_the_list(self):
        self.assertEqual(
            qa.render("- a\n1. b\n\n- c\nđoạn\n"),
            "<ul><li>\na\n</li></ul>\n<ol><li>\nb\n</li></ol>\n<ul><li>\nc\n</li></ul>\n<p>đoạn</p>\n")

    def test_too_deep_indentation_nests_only_one_level_further(self):
        self.assertEqual(qa.render("- a\n      - b\n"), "<ul><li>\na\n<ul><li>\nb\n</li></ul>\n</li></ul>\n")

    def run_command(self, data):
        with tempfile.TemporaryDirectory() as folder:
            notes = Path(folder) / "0.1.16.md"
            notes.write_bytes(data)
            return subprocess.run([sys.executable, "-I", "-B", str(SCRIPT), str(notes)], capture_output=True, text=True)

    def test_the_command_refuses_oversized_or_non_utf8_files(self):
        result = self.run_command("## Bản\n".encode())
        self.assertEqual((0, "<h2>Bản</h2>\n"), (result.returncode, result.stdout))
        self.assertNotEqual(0, self.run_command(b"\xff\xfe").returncode)
        self.assertNotEqual(0, self.run_command(b"a" * (qa.MAX_BYTES + 1)).returncode)
        self.assertEqual(0, self.run_command(b"a" * qa.MAX_BYTES).returncode)


if __name__ == "__main__":
    unittest.main()
