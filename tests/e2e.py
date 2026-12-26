#!/usr/bin/env python3
"""Drives a real Redmine, in Docker, through its own pages and its rake task, with stand-ins for the registries.

    python3 tests/e2e.py 6.1
"""
import datetime
import html
import html.parser
import http.cookiejar
import http.server
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

PLUGIN = pathlib.Path(__file__).resolve().parent.parent
VERSION = sys.argv[1] if len(sys.argv) > 1 else "latest"
PICTURES = "--pictures" in sys.argv
SITE = "http://127.0.0.1:8086"
PASSWORD = "trial-of-the-plugin"
CONFIG = pathlib.Path(tempfile.mkdtemp()) / "configuration.yml"
HERE = "http://host.docker.internal:8099"

# name => days left, registrar, status. None: the registry answers without a date.
domains = {
    "example.com": (12, "Example Registrar, Inc.", ["client transfer prohibited"]),
    "example.net": (200, "Names & Sons <b>", ["active"]),
    "example.org": (75, "Example Registrar, Inc.", ["client hold"]),
    "shop.example": (3, "Example Registrar, Inc.", ["active"]),
    "xn--ngbrx4e.example": (40, "Example Registrar, Inc.", ["active"]),
    "co.example": (None, "", []),
    "name.co.example": (55, "Second Registrar", ["active"]),
    "gone.example": (-20, "Example Registrar, Inc.", ["redemption period"]),
}
asked, down = [], []


def day(days):
    return (datetime.datetime.now(datetime.timezone.utc).date() + datetime.timedelta(days=days)).isoformat()


class Registries(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        asked.append(self.path)
        name = self.path.rsplit("/", 1)[-1]
        if self.path == "/dns.json":
            return self.say(200, {"services": [[["com", "net"], [HERE + "/one/"]], [["org", "example"], [HERE + "/two"]]]})
        if name in down:
            return self.say(503, {})
        if self.path.startswith("/two/") and not self.path.startswith("/two/moved/"):
            self.send_response(302)
            self.send_header("Location", "/two/moved/domain/" + name)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        if name not in domains:
            return self.say(404, {"errorCode": 404})
        days, registrar, status = domains[name]
        events = [{"eventAction": "registration", "eventDate": "2010-01-01T00:00:00Z"}]
        if days is not None:
            events.append({"eventAction": "expiration", "eventDate": day(days) + "T10:00:00Z"})
        return self.say(200, {"objectClassName": "domain", "ldhName": name.upper(), "status": status, "events": events,
                              "entities": [{"roles": ["registrar"], "vcardArray": ["vcard", [["version", {}, "text", "4.0"], ["fn", {}, "text", registrar]]]}]})

    def say(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/rdap+json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


def docker(*arguments, stdin=None):
    done = subprocess.run(["docker", *arguments], capture_output=True, text=True, input=stdin)
    return done.stdout + done.stderr


def check(what, good, seen=None):
    print(("ok   " if good else "FAIL ") + what, "" if good else repr(seen)[:1800], flush=True)
    if not good:
        print(docker("logs", "--tail", "60", "rm"))
        print(docker("exec", "rm", "sh", "-c", "tail -60 log/production.log 2>/dev/null"))
        sys.exit(1)


def runner(code):
    """What the code printed, and its errors before it: Ruby writes warnings there."""
    done = subprocess.run(["docker", "exec", "-i", "rm", "bundle", "exec", "rails", "runner", "-"], capture_output=True, text=True, input=code)
    return done.stderr + done.stdout


def task():
    return docker("exec", "rm", "bundle", "exec", "rake", "redmine:domain_expiry")


class Page(html.parser.HTMLParser):
    """The forms of a page, and the links that post or delete."""

    def __init__(self, text):
        super().__init__()
        self.text, self.forms, self.token, self.select, self.links = text, [], None, None, []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and a.get("name") == "csrf-token":
            self.token = a["content"]
        elif tag == "form":
            self.forms.append({"action": a.get("action", ""), "fields": {}, "options": {}})
        elif tag == "a" and a.get("data-method"):
            self.links.append((a["data-method"], a["href"]))
        elif self.forms and a.get("name"):
            fields = self.forms[-1]["fields"]
            if tag == "input" and a.get("type") in ("checkbox", "radio"):
                if "checked" in a:
                    fields[a["name"]] = a.get("value", "1")
            elif tag == "input" and a.get("type") != "submit":
                fields[a["name"]] = a.get("value") or ""
            elif tag == "textarea":
                fields[a["name"]] = ""
            elif tag == "select":
                self.select = a["name"]
        elif tag == "option" and self.select and self.forms:
            fields = self.forms[-1]["fields"]
            self.forms[-1]["options"].setdefault(self.select, []).append(a.get("value", ""))
            if "selected" in a or self.select not in fields:
                fields[self.select] = a.get("value", "")

    def handle_endtag(self, tag):
        if tag == "select":
            self.select = None

    def form(self, field):
        return next((form for form in self.forms if field in form["fields"]), None)

    def row(self, name):
        """The words in the table's row of this domain."""
        for found in re.findall(r'<tr id="domain-\d+">.*?</tr>', self.text, re.S):
            if f'<bdi dir="ltr">{name}</bdi>' in found:
                return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", found))).strip()
        return ""

    def id_of(self, name):
        return re.search(r'<tr id="domain-(\d+)">\s*<td class="name"><bdi dir="ltr">' + re.escape(name) + "</bdi>", self.text).group(1)


class Person:
    def __init__(self, login):
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        page = self.get("/login")
        self.post(page, "/login", {**page.form("username")["fields"], "username": login, "password": PASSWORD})

    def get(self, path):
        with self.opener.open(SITE + path, timeout=60) as reply:
            return Page(reply.read().decode())

    def post(self, page, path, fields):
        data = urllib.parse.urlencode({"authenticity_token": page.token, **fields}, doseq=True).encode()
        with self.opener.open(SITE + path, data=data, timeout=60) as reply:
            return Page(reply.read().decode())

    def refused(self, path, page=None, fields=None):
        try:
            self.get(path) if page is None else self.post(page, path, fields or {})
        except urllib.error.HTTPError as answer:
            return answer.code
        return 200


def wait_for_redmine():
    end = time.time() + 240
    while time.time() < end:
        try:
            urllib.request.urlopen(SITE + "/login", timeout=5).read()
            return
        except (urllib.error.URLError, OSError):
            if "true" not in docker("inspect", "-f", "{{.State.Running}}", "rm"):
                check("Redmine starts", False, "it stopped")
            time.sleep(1)
    check("Redmine starts", False, "no answer in 240 seconds")


def settled(person, names):
    """The page once the background job has read these domains."""
    end = time.time() + 30
    while time.time() < end:
        page = person.get(LIST)
        if not any("being asked" in page.row(name) or not page.row(name) for name in names):
            return page
        time.sleep(0.5)
    check("the dates are read in the background", False, page.text[-3000:])


threading.Thread(target=http.server.ThreadingHTTPServer(("0.0.0.0", 8099), Registries).serve_forever, daemon=True).start()
CONFIG.parent.chmod(0o755)
CONFIG.write_text(f'default:\n  domain_expiry_registries: "{HERE}/dns.json"\n')
CONFIG.chmod(0o644)
docker("rm", "-f", "rm")
print(docker("run", "-d", "--name", "rm", "-p", "127.0.0.1:8086:3000", "--add-host", "host.docker.internal:host-gateway",
             "-e", "REDMINE_PLUGINS_MIGRATE=1", "-v", f"{PLUGIN}:/usr/src/redmine/plugins/redmine_domain_expiry:ro",
             "-v", f"{CONFIG.parent}:/trial:ro", "--entrypoint", "sh", f"redmine:{VERSION}", "-c",
             "cp /trial/configuration.yml config/configuration.yml; exec /docker-entrypoint.sh rails server -b 0.0.0.0")[:300])
wait_for_redmine()
print("Redmine", docker("exec", "rm", "sh", "-c", "sed -n '/MAJOR =/p;/MINOR =/p;/TINY  *=/p' lib/redmine/version.rb").split())
load = docker("exec", "-e", "REDMINE_LANG=en", "rm", "bundle", "exec", "rake", "redmine:load_default_data")
out = runner((PLUGIN / "tests/setup.rb").read_text())
ids = next((json.loads(line[4:]) for line in out.splitlines() if line.startswith("IDS ")), None)
check("the trial's people and project are there", ids, load[-600:] + out[-1200:])
admin, sara, omar, nour = (Person(login) for login in ("admin", "sara", "omar", "nour"))
LIST = "/projects/websites/domains"

# ---- adding
page = nour.get("/projects/websites")
check("the project has a Domains tab", f'href="{LIST}"' in page.text, page.text[:3000])
check("a project without the module has none", "/projects/other/domains" not in admin.get("/projects/other").text and admin.refused("/projects/other/domains") == 403)
page = nour.get(LIST)
form = page.form("names")
check("an empty list and a form", "No domains yet." in page.text and form, page.text[-3000:])
check("only people who can be given an issue are offered", sorted(filter(None, form["options"]["assigned_to_id"])) == sorted(str(ids[who]) for who in ("omar", "nour")), form)
page = nour.post(page, LIST, {"names": "please renew version 1.2.60 at 192.0.2.1 for me@example.com"})
check("a text without a name adds nothing", "No domain name found" in page.text and "No domains yet." in page.text, page.text[-3000:])

names = "https://Example.com/shop/page.html\nexample.net, EXAMPLE.ORG;\nshop.example عربي.example www.name.co.example\nmissing.com nothing.invalidending berlin.de"
page = nour.post(page, LIST, {"names": names, "assigned_to_id": ids["omar"]})
check("nine names are taken out of the text", "9 domains added." in page.text, page.text[-3000:])
page = settled(nour, ["example.com", "example.net", "example.org", "shop.example", "www.name.co.example", "missing.com", "nothing.invalidending", "berlin.de"])
check("the date, the days left, the registrar and the person", all(word in page.row("example.com") for word in (day(12), "12 days", "Example Registrar, Inc.", "Omar Trial")), page.row("example.com"))
check("a registrar's name is shown as text, not as markup", "Names &amp; Sons &lt;b&gt;" in page.text, page.row("example.net"))
check("a domain on hold says so", "On hold" in page.row("example.org") and day(75) in page.row("example.org"), page.row("example.org"))
check("a name in Arabic letters reads as one", day(40) in page.row("عربي.example"), re.findall(r"<bdi.*?</bdi>", page.text))
check("the name that has a date is found under a two-part ending", day(55) in page.row("www.name.co.example") and "Second Registrar" in page.row("www.name.co.example"), page.row("www.name.co.example"))
check("an unknown domain, an unknown ending and a silent registry are told apart",
      "does not know this domain" in page.row("missing.com") and "no such ending" in page.row("nothing.invalidending") and "publishes no date" in page.row("berlin.de"),
      [page.row(name) for name in ("missing.com", "nothing.invalidending", "berlin.de")])
order = re.findall(r'<td class="name"><bdi dir="ltr">(.*?)</bdi>', page.text)
check("the nearest date comes first and names without one come last", order[:2] == ["shop.example", "example.com"] and set(order[-3:]) == {"berlin.de", "missing.com", "nothing.invalidending"}, order)
page = nour.post(page, LIST, {"names": "example.com"})
check("a name that is there already is not added twice", "in the list already" in page.text and page.text.count(">example.com</bdi>") == 1, page.text[-3000:])

# ---- who may do what, in which language
page = sara.get(LIST)
check("a reader sees the list in French, without the form or the buttons", "Domaines" in page.text and "12 jours" in page.row("example.com") and not page.form("names") and not [link for link in page.links if "/domains" in link[1]], page.links)
check("and may not add, change or remove", [sara.refused(LIST, page, {"names": "example.edu"}), sara.refused(f"{LIST}/{page.id_of('example.com')}", page, {"_method": "delete"}),
      sara.refused(f"{LIST}/read", page)] == [403, 403, 403])
page = omar.get(LIST)
check("in Arabic for Omar", "الدومينات" in page.text and "12 يومًا" in page.row("example.com") and "3 أيام" in page.row("shop.example"), page.row("example.com"))

# ---- a date by hand
page = nour.get(LIST)
edit = f"{LIST}/{page.id_of('berlin.de')}"
form = nour.get(edit + "/edit")
nour.post(form, edit, {"_method": "put", "assigned_to_id": ids["nour"], "expires_on": day(20)})
page = nour.get(LIST)
check("a date can be written where the registry gives none", day(20) in page.row("berlin.de") and "Date written by hand" in page.row("berlin.de") and "Nour Trial" in page.row("berlin.de"), page.row("berlin.de"))
own = f"{LIST}/{page.id_of('example.com')}"
form = nour.get(own + "/edit")
nour.post(form, own, {"_method": "put", "assigned_to_id": ids["omar"], "expires_on": day(900)})
check("but the registry's own date stays", not form.form("expires_on") and day(12) in nour.get(LIST).row("example.com"), nour.get(LIST).row("example.com"))
form = nour.get(edit + "/edit")
nour.post(form, edit, {"_method": "put", "assigned_to_id": ids["nour"], "expires_on": "not a date"})
check("words are not a date", day(20) in nour.get(LIST).row("berlin.de"), nour.get(LIST).row("berlin.de"))
nour.post(form, edit, {"_method": "put", "assigned_to_id": ids["nour"], "expires_on": day(20)})

# ---- the task
asked.clear()
out = task()
check("three dates are near, so three issues are opened, and nothing is read twice in a day", "Domains read: 0, issues opened: 3, failed: 0" in out and not [path for path in asked if "domain/" in path], [out[-1500:], asked])
page = nour.get(LIST)
issue = re.search(r"#(\d+)", page.row("example.com"))
check("the list links to the issue", issue, page.row("example.com"))
out = runner(f"issue = Issue.find({issue.group(1)}); puts({{s: issue.subject, d: issue.description, due: issue.due_date, to: issue.assigned_to&.login, by: issue.author.login, p: issue.project.identifier}}.to_json)")
row = re.search(r"^\{.*\}$", out, re.M)
check("the issue can be read", row, out[-800:])
seen = json.loads(row.group(0))
check("with the name, the day and the person", seen["s"] == f"example.com expires on {day(12)}" and seen["due"] == day(12) and seen["to"] == "omar" and seen["by"] == "nour" and "It is registered at Example Registrar, Inc.\n" in seen["d"].replace("\r", "") + "\n", seen)
out = task()
check("the next day opens no second issue", "issues opened: 0, failed: 0" in out, out[-1500:])

# ---- a registry that does not answer, then a renewal
runner("DomainExpiry.update_all(read_at: 9.days.ago)")
down.append("example.com")
out = task()
page = nour.get(LIST)
check("when a registry does not answer, the date from before stays", "failed: 0" in out and day(12) in page.row("example.com") and "did not answer" in page.row("example.com"), [out[-1500:], page.row("example.com")])
check("a date by hand stays when the registry is read again", day(20) in page.row("berlin.de") and "by hand" in page.row("berlin.de"), page.row("berlin.de"))
down.clear()
domains["example.com"] = (377, "Example Registrar, Inc.", ["active"])
out = task()
page = nour.get(LIST)
notes = runner(f"puts Issue.find({issue.group(1)}).journals.map(&:notes).to_json").splitlines()[-1]
check("a renewal gets its new date, and a note on the open issue", day(377) in page.row("example.com") and f"example.com is renewed. It now expires on {day(377)}." in notes and "issues opened: 0" in out, [out[-1500:], notes, page.row("example.com")])
asked.clear()
runner("DomainExpiry.update_all(read_at: 2.days.ago)")
task()
check("far dates are read once a week and near ones every day", not [path for path in asked if path.endswith("/example.net")] and [path for path in asked if path.endswith("/shop.example")], asked)
asked.clear()
page = nour.get(LIST)
nour.post(page, LIST + "/read", {})
time.sleep(3)
check("the button reads them all now", [path for path in asked if path.endswith("/example.net")], asked)

# ---- the settings
SETTINGS = "/settings/plugin/redmine_domain_expiry"
page = admin.get(SETTINGS)
form = page.form("settings[days_before]")
check("30 days to begin with", form["fields"]["settings[days_before]"] == "30" and "arabyhost.com" in admin.get("/admin/plugins").text, form)
admin.post(page, SETTINGS, {**form["fields"], "settings[days_before]": "60"})
out = task()
check("a longer warning opens the ones in between", "issues opened: 2, failed: 0" in out, out[-1500:])
admin.post(admin.get(SETTINGS), SETTINGS, {**form["fields"], "settings[days_before]": "0"})
runner("DomainExpiry.update_all(warned_for: nil)")
check("0 opens none", "issues opened: 0, failed: 0" in task())
admin.post(admin.get(SETTINGS), SETTINGS, {**form["fields"], "settings[days_before]": "30"})
runner("DomainExpiry.where.not(expires_on: nil).each {|domain| domain.update_column(:warned_for, domain.expires_on)}")

if PICTURES:
    from playwright.sync_api import sync_playwright

    (PLUGIN / "screenshots").mkdir(exist_ok=True)
    domains["example.com"] = (12, "Example Registrar, Inc.", ["active"])
    domains["example.net"] = (200, "Second Registrar", ["active"])
    runner("DomainExpiry.where(name: %w[missing.com nothing.invalidending www.name.co.example]).destroy_all")
    nour.post(nour.get(LIST), LIST + "/read", {})
    time.sleep(3)
    number = re.search(r"#(\d+)", nour.get(LIST).row("example.com")).group(1)
    with sync_playwright() as play:
        browser = play.chromium.launch()
        for name, login, path, frame, width in [("domains", "nour", LIST, "#content", 1180), ("domains-ar", "omar", LIST, "#content", 1180),
                                                ("issue", "nour", f"/issues/{number}", "#content", 1180), ("domains-phone", "nour", LIST, None, 390)]:
            tab = browser.new_context(viewport={"width": width, "height": 860}, device_scale_factor=2).new_page()
            tab.goto(SITE + "/login")
            tab.fill("#username", login)
            tab.fill("#password", PASSWORD)
            tab.press("#password", "Enter")
            tab.wait_for_url(lambda url: "/login" not in url)
            tab.goto(SITE + path)
            wide = tab.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f"the page {name} is not wider than its window", wide <= 0, wide)
            target = PLUGIN / f"screenshots/{name}.png"
            tab.locator(frame).first.screenshot(path=target) if frame else tab.screenshot(path=target)
        browser.close()

# ---- a registry that adds a year by itself on the day
runner("DomainExpiry.where(name: 'shop.example').each {|domain| domain.update_columns(expires_on: Date.current - 1, warned_for: Date.current - 1, read_at: 2.days.ago)}")
domains["shop.example"] = (364, "Example Registrar, Inc.", ["auto renew period"])
task()
number = re.search(r"#(\d+)", nour.get(LIST).row("shop.example")).group(1)
out = runner(f"puts Issue.find({number}).journals.map(&:notes).to_json")
check("a date that moves after the day has passed is not called a renewal", f"The registry now shows {day(364)} for shop.example." in out and "is renewed" not in out, out[-800:])

# ---- removing
page = nour.get(LIST)
nour.post(page, f"{LIST}/{page.id_of('example.net')}", {"_method": "delete"})
check("a domain can be removed", not nour.get(LIST).row("example.net"))
out = runner("Project.find('websites').destroy; puts \"LEFT #{DomainExpiry.count}\"")
check("deleting the project removes its domains", "LEFT 0" in out, out[-1500:])
log = docker("exec", "rm", "sh", "-c", "cat log/production.log 2>/dev/null") + docker("logs", "rm")
check("no error in Redmine's log", not re.search(r"\bFATAL\b|\bERROR\b|Internal Server Error", log), re.findall(r"^.*(?:FATAL|ERROR|Internal Server Error).*$", log, re.M)[:6])
out = docker("exec", "rm", "bundle", "exec", "rake", "redmine:plugins:migrate", "NAME=redmine_domain_expiry", "VERSION=0")
check("the table goes away when the plugin is uninstalled", "domain_expiries" in out and "error" not in out.lower(), out[-1500:])
print("all passed")
