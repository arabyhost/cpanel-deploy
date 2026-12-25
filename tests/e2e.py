#!/usr/bin/env python3
"""Drives a real Nextcloud, in Docker, as two people, with a stand-in for IANA's list and the registries.

    pip install playwright && playwright install chromium
    python3 tests/e2e.py 35 [--pictures]
"""
import base64
import datetime
import http.server
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

from playwright.sync_api import expect, sync_playwright

APP = pathlib.Path(__file__).resolve().parent.parent
VERSION = sys.argv[1]
PICTURES = "--pictures" in sys.argv
SITE = "http://localhost:8086"
PASSWORD = "a-Long-Pass-4-tests"
ARABIC = "xn--mgbh0fb.com"

asked, down = [], set()


def days(number):
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=number, hours=6)).strftime("%Y-%m-%dT%H:%M:%SZ")


def domain(left, registrar="Example Registrar", status=("active",)):
    events = [{"eventAction": "registration", "eventDate": "2015-01-01T00:00:00Z"}]
    if left is not None:
        events.append({"eventAction": "expiration", "eventDate": days(left)})
    return {"objectClassName": "domain", "events": events, "status": list(status), "entities": [
        {"objectClassName": "entity", "roles": ["registrar"], "vcardArray": ["vcard", [["version", {}, "text", "4.0"], ["fn", {}, "text", registrar]]]}]}


KNOWN = {
    "alnoor-clinic.com": domain(212, "Registrar One"),
    "alnoor-shop.com": domain(9, "Registrar Two"),
    "alnoor-academy.org": domain(26, "Registrar One"),
    "alnoor-old.com": domain(-12, "Registrar Two", ["redemption period"]),
    "alnoor-store.co.uk": domain(330, "Registrar Three"),
    "co.uk": domain(None),
    ARABIC: domain(95, "Registrar One"),
    "undated.org": domain(None),
}


class Registries(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = urllib.parse.unquote(self.path)
        asked.append(path)
        if path == "/dns.json":
            body = {"services": [[["com", "org", "uk"], [f"http://host.docker.internal:{api.server_port}/"]]]}
        else:
            body = KNOWN.get(path.removeprefix("/domain/"))
        code = 503 if path in down else 200 if body else 404
        data = json.dumps(body or {}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/rdap+json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


def docker(*arguments):
    done = subprocess.run(["docker", *arguments], capture_output=True, text=True)
    return done.stdout + done.stderr


def occ(*arguments, env=()):
    return docker("exec", "-u", "www-data", *[x for e in env for x in ("-e", e)], "nc", "php", "occ", *arguments)


def check(what, good, seen=None):
    print(("ok   " if good else "FAIL ") + what, "" if good else repr(seen)[:1500], flush=True)
    if not good:
        print(docker("exec", "nc", "sh", "-c", "tail -n 25 data/nextcloud.log | cut -c1-1500"))
        sys.exit(1)


def sql(line):
    return docker("exec", "-u", "www-data", "nc", "php", "-r", f"echo json_encode((new PDO('sqlite:data/nc.db'))->query({json.dumps(line)})->fetchAll(PDO::FETCH_ASSOC));")


def a_day_later():
    """Makes every date a day old and runs the hourly job, as cron does. Gives what the registries were asked."""
    sql("UPDATE oc_domain_expiry SET checked = 1")
    job = json.loads(occ("background-job:list", "--class", "OCA\\DomainExpiry\\BackgroundJob\\ReadDates", "--output=json"))[0]["id"]
    asked.clear()
    print("     " + occ("background-job:execute", "--force-execute", str(job)).strip().splitlines()[-1])
    return [path for path in asked if path != "/dns.json"]


def ocs(user, path, method="GET"):
    request = urllib.request.Request(f"{SITE}/ocs/v2.php/{path}{'&' if '?' in path else '?'}format=json", None, {
        "Authorization": "Basic " + base64.b64encode(f"{user}:{PASSWORD}".encode()).decode(), "OCS-APIRequest": "true"}, method=method)
    with urllib.request.urlopen(request, timeout=60) as page:
        return json.load(page)["ocs"]["data"]


def reminders(user):
    return [(n["subject"], n["message"]) for n in ocs(user, "apps/notifications/api/v2/notifications") if n["app"] == "domain_expiry"]


def sign_in(browser, user, **options):
    page = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2, **options).new_page()
    page.on("pageerror", lambda e: problems.append(str(e)) if "domain_expiry" in (e.stack or "") else None)
    page.goto(f"{SITE}/index.php/login")
    page.fill("#user", user)
    page.fill("#password", PASSWORD)
    page.keyboard.press("Enter")
    page.wait_for_url(re.compile(r"/apps/"), timeout=60000)
    return page


def picture(page, name):
    if PICTURES:
        page.wait_for_timeout(1500)
        page.screenshot(path=str(APP / "screenshots" / f"{name}.png"))


def rows(page):
    expect(page.locator("#de-list [data-waiting]")).to_have_count(0, timeout=60000)
    return {row.locator("bdi").inner_text(): row.inner_text() for row in page.locator("#de-list .de-row").all()}


api = http.server.ThreadingHTTPServer(("0.0.0.0", 0), Registries)
threading.Thread(target=api.serve_forever, daemon=True).start()
problems = []
copy = pathlib.Path(tempfile.mkdtemp()) / "domain_expiry"
shutil.copytree(APP, copy, ignore=shutil.ignore_patterns(".git", "tests", "dist", "screenshots"))
docker("rm", "-f", "nc")
print(docker("run", "-d", "--name", "nc", "-p", "8086:80", "--add-host", "host.docker.internal:host-gateway",
             "-e", "SQLITE_DATABASE=nc", "-e", "NEXTCLOUD_ADMIN_USER=admin", "-e", f"NEXTCLOUD_ADMIN_PASSWORD={PASSWORD}",
             f"nextcloud:{VERSION}-apache").strip()[-120:])
for _ in range(90):
    if "installed: true" in occ("status"):
        break
    time.sleep(2)
print(re.search(r"versionstring: .*", occ("status"))[0])
docker("cp", str(copy), "nc:/var/www/html/custom_apps/")
docker("exec", "nc", "chown", "-R", "www-data:", "/var/www/html/custom_apps")
for person, name in (("sara", "Sara Adel"), ("omar", "Omar Nabil")):
    occ("user:add", "--password-from-env", "--display-name", name, person, env=[f"OC_PASS={PASSWORD}"])
occ("background:cron")
occ("app:disable", "firstrunwizard")
occ("config:system:set", "allow_local_remote_servers", "--value=true", "--type=boolean")
occ("config:system:set", "overwrite.cli.url", f"--value={SITE}")
occ("config:system:set", "ratelimit.protection.enabled", "--value=false", "--type=boolean")
said = occ("app:enable", "domain_expiry")
check("the app turns on", "enabled" in said, said)
occ("config:app:set", "domain_expiry", "registries", "--lazy", f"--value=http://host.docker.internal:{api.server_port}/dns.json")

with sync_playwright() as play:
    browser = play.chromium.launch()

    # ------------------------------------------------------------ the list
    sara = sign_in(browser, "sara")
    sara.goto(f"{SITE}/index.php/apps/domain_expiry/")
    check("an empty list says what to do", sara.locator("#de-empty").is_visible())
    check("it is in the menu", any(e["id"] == "domain_expiry" and e["name"] == "Domain expiry" for e in ocs("sara", "core/navigation/apps")))
    box, answer = sara.locator("#de-text"), sara.locator("#de-answer")

    def add(text):
        box.fill(text)
        sara.locator("#de-add button").click()
        expect(sara.locator("#de-add button")).to_be_enabled(timeout=20000)
        return rows(sara)

    add("no name in this")
    check("a text without a name", "no domain name" in answer.inner_text(), answer.inner_text())
    down.add("/dns.json")
    seen = add("alnoor-clinic.com")
    check("no list, no guess", "did not answer" in seen["alnoor-clinic.com"], seen)
    down.clear()
    seen = add("Renew https://www.alnoor-shop.com/offers?id=2 and alnoor-academy.org; info@example.net\n مثال.com\tshop.alnoor-store.co.uk")
    check("the names in a text", set(seen) == {"alnoor-clinic.com", "alnoor-shop.com", "alnoor-academy.org", "مثال.com", "alnoor-store.co.uk"}, seen)
    check("days and registrar", "9 days left" in seen["alnoor-shop.com"] and "Registrar Two" in seen["alnoor-shop.com"], seen)
    add("alnoor-shop.com")
    check("a name that is there already", "already" in answer.inner_text(), answer.inner_text())
    seen = add("www.alnoor-shop.com page.php alnoor-old.com nobody-has-this.com undated.org example.eg")
    check("the same domain again, and a file name, disappear", len([n for n in seen if "shop" in n]) == 1 and "page.php" not in seen, seen)
    check("a lost domain says so", "Lost after it expired" in seen["alnoor-old.com"] and "Expired" in seen["alnoor-old.com"], seen)
    check("a free name says so", "Nobody has registered" in seen["nobody-has-this.com"], seen)
    check("a registry without dates says so", "does not publish" in seen["undated.org"] and "does not publish" in seen["example.eg"], seen)
    sara.reload()
    check("the nearest date comes first", list(rows(sara))[:4] == ["alnoor-old.com", "alnoor-shop.com", "alnoor-academy.org", "مثال.com"], list(rows(sara)))
    for name in ("nobody-has-this.com", "undated.org", "example.eg"):
        sara.locator(".de-row", has_text=name).locator(".de-remove").click()
        sara.locator(".de-row", has_text=name).wait_for(state="detached")
    check("a row can be removed", len(rows(sara)) == 6, rows(sara))

    # ------------------------------------------------------------ reminders
    now = reminders("sara")
    check("reminders for what is near", sorted(s for s, _ in now) == ["alnoor-academy.org expires in 26 days", "alnoor-old.com has expired", "alnoor-shop.com expires in 9 days"], now)
    check("with the date and the registrar", any("Registrar Two" in m and str(datetime.date.today().year)[:2] in m for _, m in now), now)
    again = a_day_later()
    check("the job asks once about each name", sorted(again) == sorted(set(again)) and "/domain/alnoor-shop.com" in again, again)
    check("and reminds nobody twice", len(reminders("sara")) == 3, reminders("sara"))
    KNOWN["alnoor-shop.com"] = domain(6, "Registrar Two")
    down.add("/domain/alnoor-academy.org")
    a_day_later()
    check("a week before, the next reminder takes the place of the last", [s for s, _ in reminders("sara") if "shop" in s] == ["alnoor-shop.com expires in 6 days"], reminders("sara"))
    sara.reload()
    check("a registry that is down does not lose the date", "26 days left" in rows(sara)["alnoor-academy.org"], rows(sara))
    picture(sara, "list")
    if PICTURES:
        sara.locator("#notifications button, .notifications-button button").first.click()
        picture(sara, "reminder")
        sara.keyboard.press("Escape")
    KNOWN["alnoor-shop.com"] = domain(371, "Registrar Two")
    a_day_later()
    check("after renewing, the reminder is gone", not any("shop" in s for s, _ in reminders("sara")), reminders("sara"))
    down.clear()

    # ------------------------------------------------------------ the dashboard
    items = ocs("sara", "apps/dashboard/api/v2/widget-items?widgets[]=domain_expiry")["domain_expiry"]
    check("the widget has the nearest dates", [i["title"] for i in items["items"]][:3] == ["alnoor-old.com", "alnoor-academy.org", "مثال.com"], items)
    occ("user:setting", "sara", "dashboard", "layout", "domain_expiry,files")
    occ("user:setting", "sara", "dashboard", "firstRun", "0")
    sara.goto(f"{SITE}/index.php/apps/dashboard/")
    sara.get_by_text("alnoor-academy.org").first.wait_for(timeout=30000)
    check("and the dashboard draws it", True)
    picture(sara, "dashboard")

    # ------------------------------------------------------------ another person
    omar = sign_in(browser, "omar")
    omar.goto(f"{SITE}/index.php/apps/domain_expiry/")
    check("nobody sees another's list", rows(omar) == {} and reminders("omar") == [], rows(omar))
    number = json.loads(sql("SELECT id FROM oc_domain_expiry WHERE user_id = 'sara'"))[0]["id"]
    codes = omar.evaluate("""async id => Promise.all([['DELETE', ''], ['POST', '/read']].map(async ([method, end]) =>
        (await fetch(OC.generateUrl('/apps/domain_expiry/domains/' + id + end), {method, headers: {requesttoken: OC.requestToken}})).status))""", number)
    check("nor changes it", codes == [404, 404], codes)
    omar.locator("#de-text").fill("alnoor-clinic.com")
    omar.keyboard.press("Enter")
    omar.locator(".de-row", has_text="212 days left").wait_for(timeout=20000)
    again = a_day_later()
    check("one question for two people", again.count("/domain/alnoor-clinic.com") == 1, again)
    omar.set_viewport_size({"width": 390, "height": 760})
    omar.wait_for_timeout(500)
    wide = omar.evaluate("document.querySelector('.de').scrollWidth - document.querySelector('.de').clientWidth")
    check("it fits a phone", wide <= 0, wide)
    picture(omar, "phone")

    # ------------------------------------------------------------ Arabic, and leaving
    occ("user:setting", "sara", "core", "lang", "ar")
    page = sign_in(browser, "sara", locale="ar")
    page.goto(f"{SITE}/index.php/apps/domain_expiry/")
    seen = page.locator(".de").inner_text()
    check("Arabic", "الدومينات التي تتابعها" in seen and "انتهى" in seen and " left" not in seen, seen)
    picture(page, "arabic")
    text = reminders("sara")
    check("Arabic reminders", any("ينتهي alnoor-academy.org بعد 26 يومًا" in s for s, _ in text), text)
    check("no errors in the browser", problems == [], problems)
    browser.close()

occ("user:delete", "sara")
left = json.loads(sql("SELECT user_id FROM oc_domain_expiry"))
check("a deleted account leaves nothing", [r["user_id"] for r in left] == ["omar"], left)
log = docker("exec", "nc", "sh", "-c", "grep -a '\"app\":\"domain_expiry\"' data/nextcloud.log")
check("no errors of ours in the log", log.strip() == "", log)
docker("rm", "-f", "nc")
