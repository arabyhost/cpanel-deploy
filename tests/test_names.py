"""The commands, the settings and the menu have to use the package's name and commands that exist."""
import json
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        text = f.read()
    return text, json.loads(re.sub(r",(\s*[}\]])", r"\1", re.sub(r"(?m)^\s*//.*$", "", text)))


class Files(unittest.TestCase):
    def test_resources(self):
        with open(os.path.join(ROOT, "zone_check.py"), encoding="utf-8") as f:
            code = f.read()
        commands = {re.sub(r"(?<!^)(?=[A-Z])", "_", c).lower() for c in re.findall(r"class (\w+)Command\(", code)}
        _, palette = load("Default.sublime-commands")
        for entry in palette:
            self.assertIn(entry["command"], commands | {"edit_settings"})
        for name in ("Default.sublime-commands", "Main.sublime-menu"):
            text, _ = load(name)
            for path in re.findall(r"\$\{packages\}/([^\"]+)", text):
                self.assertTrue(path.startswith("DNS Zone Check/"), path)
                self.assertTrue(os.path.exists(os.path.join(ROOT, path.split("/", 1)[1])), path)
        _, settings = load("DNS Zone Check.sublime-settings")
        for key in settings:
            self.assertIn('settings.get("%s")' % key, code)
