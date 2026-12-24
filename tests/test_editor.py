"""Runs inside Sublime Text, with the package UnitTesting."""
import unittest

try:
    import sublime
except ImportError:
    raise unittest.SkipTest("needs Sublime Text")
from unittesting import DeferrableTestCase

TEXT = "$ORIGIN example.com.\n@ 60 MX 10 mail.example.com\n_dmarc 60 TXT v=DMARC1; p=none\nlan 60 A 10.0.0.1\n"
KEYS = ["dns_zone_check_error", "dns_zone_check_warning", "dns_zone_check_note"]


class Editor(DeferrableTestCase):
    def setUp(self):
        self.window = sublime.active_window()
        self.view = self.window.new_file()
        self.view.set_scratch(True)
        self.view.run_command("append", {"characters": TEXT})

    def tearDown(self):
        self.view.close()
        self.window.destroy_output_panel("dns_zone_check")

    def marked(self):
        return [[self.view.substr(r) for r in self.view.get_regions(k)] for k in KEYS]

    def text(self):
        return self.view.substr(sublime.Region(0, self.view.size()))

    def test_marks_list_and_clear(self):
        self.view.run_command("dns_zone_check")
        self.assertEqual(self.marked(), [["mail.example.com", "; p=none"], [], ["10.0.0.1"]])
        self.assertEqual(self.view.get_status("dns_zone_check"), "DNS Zone Check: 2 errors, 1 note")
        panel = self.window.find_output_panel("dns_zone_check")
        shown = panel.substr(sublime.Region(0, panel.size()))
        self.assertIn("    2:12  error    The dot at the end is missing", shown)
        self.view.run_command("dns_zone_check_clear")
        self.assertEqual(self.marked(), [[], [], []])
        self.assertEqual(self.view.get_status("dns_zone_check"), "")
        self.assertIsNone(self.window.find_output_panel("dns_zone_check"))

    def test_repairs(self):
        self.view.run_command("dns_zone_check", {"panel": False})
        self.view.run_command("dns_zone_check_fix", {"number": 0})
        self.assertIn("mail.example.com.\n", self.text())
        self.view.run_command("dns_zone_check_fix", {"number": 0})
        self.assertIn('TXT "v=DMARC1; p=none"\n', self.text())
        self.assertEqual(self.marked(), [[], [], ["10.0.0.1"]])
        self.view.run_command("undo")
        self.assertIn("TXT v=DMARC1; p=none\n", self.text())

    def test_checks_again_while_typing(self):
        self.view.run_command("dns_zone_check", {"panel": False})
        end = self.view.find("mail.example.com", 0, sublime.LITERAL).end()
        self.view.sel().clear()
        self.view.sel().add(end)
        self.view.run_command("insert", {"characters": "."})
        yield lambda: self.marked()[0] == ["; p=none"]

    def test_says_nothing_before_it_is_asked(self):
        self.view.run_command("append", {"characters": "@ 60 A x\n"})
        yield 900
        self.assertEqual(self.marked(), [[], [], []])

    def test_an_empty_file(self):
        empty = self.window.new_file()
        empty.set_scratch(True)
        empty.run_command("dns_zone_check")
        self.assertEqual(empty.get_status("dns_zone_check"), "DNS Zone Check: nothing found")
        empty.close()
