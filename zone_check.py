"""DNS Zone Check for Sublime Text. The checks themselves are in the folder dnszone."""
import html
import os
import re

import sublime
import sublime_plugin

from .dnszone import check

SETTINGS = "DNS Zone Check.sublime-settings"
PANEL = "dns_zone_check"
STATUS = "dns_zone_check"
LEVELS = {"error": "region.redish", "warning": "region.orangish", "note": "region.bluish"}
WORDS = {"error": ("error", "errors"), "warning": ("warning", "warnings"), "note": ("note", "notes")}
LARGEST = 2000000

# view id -> the problems that are on the screen
shown = {}


def key(level):
    return "dns_zone_check_" + level


def zone_name(view):
    """The zone's name out of a file name like example.com.zone or db.example.com."""
    name = os.path.basename(view.file_name() or "").lower()
    m = re.match(r"(?:db\.)?((?:[a-z0-9_-]+\.)+[a-z0-9-]{2,}?)(?:\.(?:zone|db|dns|hosts|txt|bind))?$", name)
    if not m or m[1].rsplit(".", 1)[1] in ("zone", "db", "dns", "hosts", "txt", "bind"):
        return ""
    return m[1]


def summary(problems):
    counts = ((level, sum(p.level == level for p in problems)) for level in LEVELS)
    text = ", ".join("%d %s" % (n, WORDS[level][n != 1]) for level, n in counts if n)
    return "DNS Zone Check: " + (text or "nothing found")


def clear(view):
    shown.pop(view.id(), None)
    for level in LEVELS:
        view.erase_regions(key(level))
    view.erase_status(STATUS)


def draw(view, problems):
    shown[view.id()] = problems
    for level, scope in LEVELS.items():
        mine = [(n, p) for n, p in enumerate(problems) if p.level == level]
        notes = []
        for n, p in mine:
            link = '<a href="%d">%s</a> ' % (n, html.escape(p.fix.label)) if p.fix else ""
            notes.append('<body id="dns-zone-check">%s<span>%s</span></body>' % (link, html.escape(p.message, quote=False)))
        view.add_regions(
            key(level),
            [sublime.Region(p.start, p.end) for _, p in mine],
            scope,
            "dot",
            sublime.DRAW_NO_FILL | sublime.DRAW_NO_OUTLINE | sublime.DRAW_SQUIGGLY_UNDERLINE,
            annotations=notes,
            annotation_color=view.style_for_scope(scope)["foreground"],
            on_navigate=lambda href: view.run_command("dns_zone_check_fix", {"number": int(href)}),
        )
    view.set_status(STATUS, summary(problems))


def run(view):
    if view.size() > LARGEST:
        sublime.status_message("DNS Zone Check: the file is too large")
        return None
    problems = check(view.substr(sublime.Region(0, view.size())), zone_name(view))
    draw(view, problems)
    return problems


def list_in_panel(view, problems):
    """The same list at the bottom, where F4 goes from one line to the next."""
    window = view.window()
    if not window:
        return
    panel = window.create_output_panel(PANEL)
    settings = panel.settings()
    settings.set("result_file_regex", r"^(.+?):$")
    settings.set("result_line_regex", r"^ +(\d+):(\d+) +(.*)$")
    settings.set("word_wrap", True)
    settings.set("line_numbers", False)
    lines = [(view.file_name() or "This file") + ":"]
    for p in problems:
        row, col = view.rowcol(p.start)
        lines.append("%5d:%-3d %-8s %s" % (row + 1, col + 1, p.level, p.message))
    panel.run_command("append", {"characters": "\n".join(lines) + "\n\n" + summary(problems) + "\n"})
    window.run_command("show_panel", {"panel": "output." + PANEL})


class DnsZoneCheckCommand(sublime_plugin.TextCommand):
    def run(self, edit, panel=True):
        problems = run(self.view)
        if problems is None:
            return
        if problems and panel:
            list_in_panel(self.view, problems)
        else:
            sublime.status_message(summary(problems))


class DnsZoneCheckClearCommand(sublime_plugin.TextCommand):
    def run(self, edit):
        clear(self.view)
        window = self.view.window()
        if window:
            window.destroy_output_panel(PANEL)

    def is_enabled(self):
        return self.view.id() in shown


class DnsZoneCheckFixCommand(sublime_plugin.TextCommand):
    """Behind the link in an annotation. Changes nothing when the text has moved on."""

    def run(self, edit, number):
        problems = shown.get(self.view.id(), [])
        fix = problems[number].fix if number < len(problems) else None
        if fix:
            region = sublime.Region(fix.start, fix.end)
            if self.view.substr(region) == fix.old:
                self.view.replace(edit, region, fix.new)
        run(self.view)

    def is_visible(self):
        return False


class DnsZoneCheckListener(sublime_plugin.EventListener):
    def on_modified_async(self, view):
        """Checks again shortly after the last key, but only where the user asked for a check."""
        if view.id() in shown:
            count = view.change_count()
            sublime.set_timeout_async(lambda: view.id() in shown and view.change_count() == count and run(view), 400)

    def on_post_save_async(self, view):
        settings = sublime.load_settings(SETTINGS)
        name = (view.file_name() or "").lower()
        if settings.get("check_on_save") and name.endswith(tuple(settings.get("files") or ())):
            run(view)

    def on_close(self, view):
        shown.pop(view.id(), None)


def plugin_unloaded():
    for window in sublime.windows():
        for view in window.views():
            clear(view)
