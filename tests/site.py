"""Damages a site's database the way a bad import does, then finds, repairs, undoes and repairs again as its owner would."""
import json
import pathlib
import re
import subprocess

from playwright.sync_api import sync_playwright

SITE = "http://127.0.0.1:8080"
PAGE = SITE + "/administrator/index.php?option=com_arabyhosttextrepair"
SHOTS = pathlib.Path("/tmp/shots")
failed = []


def check(what, right, seen=""):
    print(("ok      " if right else "FAILED  ") + what + ("" if right else f"  <- {str(seen)[:1500]}"))
    if not right:
        failed.append(what)


def sql(query):
    done = subprocess.run(["mysql", "--default-character-set=utf8mb4", "-h127.0.0.1", "-uroot", "-proot", "joomla", "-NBre", query], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(done.stderr)
    return done.stdout.strip()

def make_arabic(page, client):
    """The default language of the site (0) or of the administrator (1), chosen where an owner chooses it."""
    page.goto(f"{SITE}/administrator/index.php?option=com_languages&view=installed&client_id={client}")
    page.wait_for_load_state("networkidle")
    page.locator("input[type=radio][name=cid][value='ar-AA']").check()
    page.evaluate("Joomla.submitbutton('installed.setDefault')")
    page.wait_for_selector("joomla-alert")


def quoted(text):
    return "CONVERT(X'" + text.encode().hex() + "' USING utf8mb4)"


# What a move does: the database is told that its UTF-8 bytes are Windows-1252, or Windows-1256.
def read_as(column, table):
    return f"CONVERT(CONVERT(CAST(CONVERT({column} USING utf8mb4) AS BINARY) USING {table}) USING utf8mb4)"


STORY = "<h2>عود النيل</h2><p>نصنع العود يدويًا في القاهرة منذ سنوات، ونشحن إلى كل المحافظات خلال ٣ أيام.</p><p>السعر يبدأ من 4,500 ج.م (شامل الحقيبة) — «ضمان سنة كاملة».</p>"
ARTICLES = [
    ("دليل اختيار العود الأول", STORY, "latin1"),
    ("مواعيد الورشة في رمضان", "<p>نفتح من ٨ مساءً إلى ٢ بعد منتصف الليل. مرحبًا بكم 👋</p>", "latin1"),
    ("صيانة الأوتار", "<p>غيّر الأوتار كل ستة أشهر، واحفظ العود بعيدًا عن الشمس.</p>", "cp1256"),
    ("أنواع الخشب", "<p>الجوز والورد والأبنوس.</p>", "latin1"),
    ("عن الورشة", "<p>هذا النص سليم ولا يحتاج إلى إصلاح، حتى مع © و« ».</p>", None),
    ("Café à Paris", "<p>Où est le garçon ? Déjà vu à l'été, naïve façade.</p>", None),
    ("Plain English", "<p>Nothing to see here.</p>", None),
]
MODULE = {"text": "اتصل بنا: 01001234567", "nested": {"list": ["الأحد", "الاثنين"], "url": "https://example.com/a?b=1&c=2"}, "empty": {}, "n": 1.5, "on": True, "json": json.dumps({"a": "شكرًا"}, ensure_ascii=False)}


def everything():
    """All the texts of the site's own tables, to compare whole states."""
    tables = {
        "j_content": "id, title, introtext, attribs", "j_modules": "id, title, content, params", "j_menu": "id, title, params", "j_extensions": "extension_id, name, params",
        "j_categories": "id, title, description, params", "j_users": "id, name, password, params", "j_tags": "id, title",
    }
    return {name: sql(f"SELECT {columns} FROM {name} ORDER BY 1") for name, columns in tables.items()}


def fill():
    for i, (title, text, _) in enumerate(ARTICLES, 101):
        sql(f"""INSERT INTO j_content (id, title, alias, introtext, `fulltext`, state, catid, created, modified, images, urls, attribs, metakey, metadesc, metadata, language)
            VALUES ({i}, {quoted(title)}, 'a-{i}', {quoted(text)}, '', 1, 2, NOW(), NOW(), '{{}}', '{{}}', '{{}}', '', '', '{{}}', '*')""")
    raw = json.dumps(MODULE, ensure_ascii=False, separators=(",", ":"))
    escaped = json.dumps(MODULE, separators=(",", ":")).replace("/", "\\/")
    for i, params in ((201, raw), (202, escaped)):
        sql(f"INSERT INTO j_modules (id, title, content, position, module, params, published, access, language) VALUES ({i}, {quoted('ساعات العمل')}, '', 'sidebar-right', 'mod_custom', {quoted(params)}, 0, 1, '*')")
    sql(f"INSERT INTO j_modules (id, title, content, position, module, params, published, access, language) VALUES (203, 'php', '', '', 'mod_custom', {quoted(chr(97) + ':1:{i:0;s:10:' + chr(34) + 'مرحبا' + chr(34) + ';}')}, 0, 1, '*')")
    sql(f"INSERT INTO j_tags (id, parent_id, lft, rgt, level, path, title, alias, description, params, metadesc, metakey, metadata, images, urls, created_time, modified_time, language) VALUES (50, 1, 1, 2, 1, 't', {quoted('آلات')}, 't', '', '{{}}', '', '', '{{}}', '{{}}', '{{}}', NOW(), NOW(), '*')")


def damage():
    for i, (_, _, how) in enumerate(ARTICLES, 101):
        if not how:
            continue
        for column in ("title", "introtext"):
            if how == "cp1256":
                # MySQL and MariaDB lose some letters with this table (ي, ت), other programs do not
                made = quoted(sql(f"SELECT {column} FROM j_content WHERE id = {i}").encode().decode(how))
            else:
                made = read_as(read_as(column, how), how) if i == 104 else read_as(column, how)
            sql(f"UPDATE j_content SET {column} = {made} WHERE id = {i}")
    for i in (201, 203):
        sql(f"UPDATE j_modules SET params = {read_as('params', 'latin1')} WHERE id = {i}")
    # settings that somebody saved again after the damage: the symbols are written as codes, such as \u00d8
    symbols = json.loads(sql("SELECT params FROM j_modules WHERE id = 201"))
    sql(f"UPDATE j_modules SET params = {quoted(json.dumps(symbols, separators=(',', ':')).replace('/', chr(92) + '/'))} WHERE id = 202")
    sql(f"UPDATE j_modules SET title = {read_as('title', 'latin1')} WHERE id IN (201, 202)")
    sql(f"UPDATE j_tags SET title = {read_as('title', 'latin1')} WHERE id = 50")


fill()
good = everything()
damage()
bad = everything()
check("the site is damaged", good != bad and "Ø¯Ù„ÙŠÙ„" in bad["j_content"], bad["j_content"][:300])
php = sql("SELECT params FROM j_modules WHERE id = 203")

def first_rows(page, name):
    """The top of the list, for the readme."""
    page.locator(".ahtr-found").scroll_into_view_if_needed()
    page.evaluate("window.scrollTo(0, 0)")
    whole = page.locator(".ahtr-found").bounding_box()
    last = page.locator(".ahtr-found tbody tr").nth(5).bounding_box()
    page.screenshot(path=SHOTS / name, full_page=True, clip={"x": whole["x"], "y": whole["y"], "width": whole["width"], "height": last["y"] + last["height"] - whole["y"]})


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(SITE + "/administrator/")
    page.fill("[name=username]", "nour")
    page.fill("[name=passwd]", "for-tests-only-1")
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")
    sql("UPDATE j_extensions SET enabled = 0 WHERE element IN ('stats', 'guidedtours', 'eos', 'privacyconsent')")
    good["j_extensions"] = bad["j_extensions"] = everything()["j_extensions"]
    check("a menu item under Components", page.locator("a[href*='com_arabyhosttextrepair']").count() >= 1)

    def state():
        page.wait_for_function("!document.querySelector('[data-do=scan]').disabled")
        return page.locator(".ahtr-state").inner_text()

    page.goto(PAGE)
    page.wait_for_load_state("networkidle")
    check("every text is translated", "COM_ARABYHOSTTEXTREPAIR_" not in page.locator("#ahtr").inner_text(), page.locator("#ahtr").inner_text())
    page.screenshot(path=SHOTS / "1-start.png")
    page.click("[data-do=scan]")
    said = state()
    # 4 articles x 2, 2 modules x 2, a tag, and the menu or category texts Joomla itself made are healthy
    check("it finds the damaged texts and no other", said == "Damaged texts found: 13.", (said, page.locator(".ahtr-found tbody").inner_text()))
    check("looking changes nothing", everything() == bad)
    listed = page.locator(".ahtr-found tbody").inner_text()
    check("before and after side by side", "Ø¯Ù„ÙŠÙ„" in listed and "دليل اختيار العود الأول" in listed, listed)
    check("the certain ones are chosen", page.locator("[data-item]:checked").count() == 13, page.locator("[data-item]:checked").count())
    page.screenshot(path=SHOTS / "2-found.png", full_page=True)
    first_rows(page, "6-found.png")

    # one text at a time
    page.evaluate("document.querySelectorAll('[data-item]').forEach(box => { box.checked = false })")
    page.click("[data-do=repair]")
    check("nothing chosen, nothing done", "at least one" in state() and everything() == bad, page.locator(".ahtr-state").inner_text())
    page.locator(".ahtr-found tbody tr", has_text="j_tags").or_(page.locator(".ahtr-found tbody tr", has_text="tags 50")).locator("input").check()
    page.click("[data-do=repair]")
    said = state()
    check("one chosen, one repaired", said == "Repaired texts: 1. Damaged texts found: 12." and sql("SELECT title FROM j_tags WHERE id = 50") == "آلات", said)

    # a text that changes between the search and the repair
    sql(f"UPDATE j_content SET title = CONCAT(title, '!') WHERE id = 103")
    page.click("[data-do=repair]")
    said = state()
    check("a text that changed meanwhile is left", said.startswith("Repaired texts: 11. Damaged texts found: 1.") and "Not changed: 1." in said and "changed since" in page.locator(".ahtr-missed").inner_text(), (said, page.locator(".ahtr-missed").inner_text()))
    sql(f"UPDATE j_content SET title = LEFT(title, CHAR_LENGTH(title) - 1) WHERE id = 103")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.click("[data-do=scan]")
    state()
    page.click("[data-do=repair]")
    check("and repaired after a new search", state() == "Repaired texts: 1.", page.locator(".ahtr-state").inner_text())
    now = everything()
    same = {name: now[name] == good[name] for name in good if name != "j_modules"}
    check("every text is as it was, to the last byte", all(same.values()), same)
    lines = {line.split("\t")[0]: line for line in now["j_modules"].splitlines()}
    before = {line.split("\t")[0]: line for line in good["j_modules"].splitlines()}
    check("settings too", all(lines[i] == before[i] for i in before if i != "203"), [(lines[i], before[i]) for i in before if i != "203" and lines[i] != before[i]])
    check("PHP's own format is not touched", sql("SELECT params FROM j_modules WHERE id = 203") == php)

    page.reload()
    page.wait_for_load_state("networkidle")
    page.screenshot(path=SHOTS / "3-history.png", full_page=True)
    check("three repairs in the list", page.locator("tr[data-batch]").count() == 3, page.locator("tr[data-batch]").count())
    page.click("[data-do=scan]")
    check("nothing is left", state() == "No damaged Arabic text was found.", page.locator(".ahtr-state").inner_text())

    # undo, except for a text that was edited since
    sql("UPDATE j_content SET title = 'مواعيد جديدة' WHERE id = 102")
    big = page.locator("tr[data-batch]", has=page.locator("td", has_text=re.compile(r"^\s*11\s*$")))
    big.locator("[data-do=undo]").click()
    said = state()
    check("undo puts back what nobody edited since", said.startswith("Put back: 10.") and "Left as they are" in said and sql("SELECT title FROM j_content WHERE id = 102") == "مواعيد جديدة", said)
    check("the symbols are as they were", sql("SELECT introtext FROM j_content WHERE id = 101") in bad["j_content"] and sql("SELECT params FROM j_modules WHERE id = 202") in bad["j_modules"])
    page.click("[data-do=scan]")
    state()
    page.click("[data-do=repair]")
    said = state()
    check("and it can be repaired again", said == "Repaired texts: 10." and sql("SELECT introtext FROM j_content WHERE id = 101") in good["j_content"], said)
    page.reload()
    page.locator("tr[data-batch] [data-do=forget]").first.click()
    state()
    check("kept texts can be deleted", page.locator("tr[data-batch]").count() == 3 and sql("SELECT COUNT(DISTINCT batch) FROM j_arabyhosttextrepair_changes") == "3", page.locator("tr[data-batch]").count())

    # who may
    answer = page.evaluate("""async () => {
      const body = new FormData();
      body.append('task', 'repair.scan');
      const got = await fetch('index.php?option=com_arabyhosttextrepair&format=json', { method: 'POST', body });
      return [got.status, await got.text()];
    }""")
    check("a request without the page's token is refused", answer[0] == 403 and '"success":false' in answer[1], answer)
    hashed = sql("SELECT password FROM j_users WHERE username = 'nour'")
    sql(f"INSERT INTO j_users (id, name, username, email, password, block, sendEmail, registerDate, params) VALUES (900, 'Editor', 'editor', 'e@example.com', '{hashed}', 0, 0, NOW(), '{{}}')")
    sql("INSERT INTO j_user_usergroup_map (user_id, group_id) VALUES (900, 7)")
    other = browser.new_page()
    other.goto(SITE + "/administrator/")
    other.fill("[name=username]", "editor")
    other.fill("[name=passwd]", "for-tests-only-1")
    other.click("button[type=submit]")
    other.wait_for_load_state("networkidle")
    got = other.goto(PAGE)
    check("an administrator who is not a Super User is refused", got.status == 403 and other.locator("[data-do=scan]").count() == 0, (got.status, other.url))
    other.close()

    # many texts, and Arabic and phone screens
    sql("INSERT INTO j_tags (parent_id, lft, rgt, level, path, title, alias, description, params, metadesc, metakey, metadata, images, urls, created_time, modified_time, language) WITH RECURSIVE n AS (SELECT 1 i UNION ALL SELECT i + 1 FROM n WHERE i < 900) SELECT 1, 1, 2, 1, 't', CONCAT("
        + read_as(quoted("قسم الآلات "), "latin1") + ", i), CONCAT('m', i), '', '{}', '', '', '{}', '{}', '{}', NOW(), NOW(), '*' FROM n")
    make_arabic(page, 1)
    page.goto(SITE + "/administrator/index.php?option=com_login&task=logout")
    page = browser.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(SITE + "/administrator/")
    page.fill("[name=username]", "nour")
    page.fill("[name=passwd]", "for-tests-only-1")
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")
    page.goto(PAGE)
    page.wait_for_load_state("networkidle")
    page.click("[data-do=scan]")
    said = state()
    check("900 texts, in Arabic", "900" in said and "النصوص التالفة" in said and page.locator("#ahtr [data-item]").count() == 200, said)
    check("and how many are shown", "200" in page.locator(".ahtr-rest").inner_text() and "900" in page.locator(".ahtr-rest").inner_text())
    page.screenshot(path=SHOTS / "4-arabic.png")
    page.set_viewport_size({"width": 390, "height": 800})
    page.wait_for_timeout(500)
    page.screenshot(path=SHOTS / "5-phone.png")
    check("nothing sticks out on a phone", page.evaluate("document.querySelector('#ahtr').scrollWidth <= document.querySelector('#ahtr').clientWidth + 1"))
    page.set_viewport_size({"width": 1280, "height": 900})
    page.click("[data-do=repair]")
    page.wait_for_function("!document.querySelector('[data-do=scan]').disabled", timeout=120000)
    check("all 900 are repaired", sql("SELECT COUNT(*) FROM j_tags WHERE title LIKE 'قسم الآلات %'") == "900", page.locator(".ahtr-state").inner_text())
    sql("DELETE FROM j_tags WHERE id > 50")
    damage()
    page.click("[data-do=scan]")
    state()
    first_rows(page, "7-found-ar.png")
    check("no error in the browser", errors == [], errors)
    browser.close()

noise = [line for line in pathlib.Path("/var/log/apache2/site.log").read_text().splitlines() if "textrepair" in line.lower() and any(word in line for word in ("Warning", "Notice", "Deprecated", "Fatal"))]
check("no warning from PHP", noise == [], noise[:5])
number = sql("SELECT extension_id FROM j_extensions WHERE element = 'com_arabyhosttextrepair'")
gone = subprocess.run(["php", "cli/joomla.php", "extension:remove", number, "-n"], cwd="/srv/site", capture_output=True, text=True, input="yes\n")
check("it leaves nothing behind", sql("SHOW TABLES LIKE '%textrepair%'") == "" and not pathlib.Path("/srv/site/media/com_arabyhosttextrepair").exists(), gone.stdout + gone.stderr)

print(f"{len(failed)} failed" if failed else "all passed")
raise SystemExit(1 if failed else 0)
