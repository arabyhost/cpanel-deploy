"""Opens both sites in a browser and checks what a reader sees: python tests/site.py [folder for pictures]"""
import re, sys
from playwright.sync_api import sync_playwright
from local import PUBLIC, SITES, call

shots = sys.argv[1] if len(sys.argv) > 1 else None
passed, failed = 0, []


def check(what, ok, seen=''):
    global passed
    if ok: passed += 1; print('ok  ', what)
    else: failed.append(what); print('FAIL', what, seen)


def answer(route, scheme='light'):
    """The pages carry their public address; the answers come from this machine"""
    r = route.request
    lang = 'en' if r.url.startswith(PUBLIC + '/en') else 'ar'
    keep = {k: v for k, v in r.headers.items() if k in ('cookie', 'content-type', 'accept', 'accept-language')}
    try:
        status, headers, body = call(lang, r.method, r.url[len(PUBLIC) + len(SITES[lang][1]):] or '/', r.post_data_buffer, keep)
        if scheme == 'dark': body = body.replace(b'class="scheme-light', b'class="scheme-dark', 1)
        route.fulfill(status=status, headers={k.lower(): v for k, v in headers.items() if k.lower() not in ('content-length', 'connection', 'transfer-encoding', 'content-encoding')}, body=body)
    except Exception as e: print('     ', r.url, str(e)[:160]); route.abort()


with sync_playwright() as p:
    browser = p.chromium.launch()

    def page(width, lang, path='/', scheme='light'):
        c = browser.new_context(viewport={'width': width, 'height': 860}, reduced_motion='reduce')
        c.route(re.compile('^' + re.escape(PUBLIC)), lambda r: answer(r, scheme))
        q = c.new_page(); q.errors = []
        q.on('pageerror', lambda e: q.errors.append(str(e)))
        r = q.goto(PUBLIC + SITES[lang][1] + path); q.wait_for_load_state('networkidle'); q.evaluate('document.fonts.ready')
        q.status = r.status
        return q

    def picture(q, name, full=True):
        if not shots: return
        q.evaluate("""async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } scrollTo(0, 0); }""")
        q.wait_for_timeout(400); q.screenshot(path=f'{shots}/{name}.jpg', type='jpeg', quality=82, full_page=full)

    for lang in ('ar', 'en'):
        q = page(1366, lang)
        want = 'rtl' if lang == 'ar' else 'ltr'
        check(f'{lang}: the home page answers', q.status == 200, q.status)
        check(f'{lang}: the direction is {want}', q.evaluate('document.documentElement.dir') == want)
        check(f'{lang}: one opening and a list', q.locator('.opening').count() == 1 and q.locator('.book .entry').count() >= 7, q.locator('.book .entry').count())
        check(f'{lang}: the opening is not repeated in the list', q.locator('.opening-title a').get_attribute('href') not in [a.get_attribute('href') for a in q.locator('.entry h2 a').all()])
        check(f'{lang}: one first heading', q.locator('h1').count() == 1, q.locator('h1').count())
        shape = q.evaluate("""() => { const c = document.querySelector('.colophon'), r = document.createRange(); const lines = {};
            r.selectNodeContents(c); for (const b of r.getClientRects()) if (b.width > 4 && b.height < 60) { const y = Math.round(b.top / 8); lines[y] = Math.max(lines[y] || 0, b.width); } return Object.values(lines); }""")
        check(f'{lang}: the colophon narrows', len(shape) > 3 and shape[-1] < shape[0] * .75, shape)
        check(f'{lang}: the current menu entry is marked', q.locator('.menu .nav-current, .menu [aria-current]').count() == 1)
        picture(q, f'{lang}-home')

        for path, name in (('/margin/', 'margin'), ('/catchword/', 'catchword'), ('/cards/', 'cards'), ('/ink/', 'members'), ('/ruling/', 'ruling'), ('/twoways/', 'plain'),
                           ('/about/', 'about'), ('/tag/page/', 'tag'), ('/author/warraq/', 'author'), ('/page/2/', 'second'), ('/nothing-here/', 'missing')):
            for width in (1366, 390):
                q = page(width, lang, path)
                want = 404 if name == 'missing' else 200
                over = q.evaluate('document.documentElement.scrollWidth - innerWidth')
                check(f'{lang} {width}: {name} answers and fits', q.status == want and over <= 0, (q.status, over))
                check(f'{lang} {width}: {name} has one first heading and no script error', q.locator('h1').count() == 1 and not q.errors, (q.locator('h1').count(), q.errors))
                if name == 'margin' and width == 1366:
                    box = q.locator('.folio').first.bounding_box(); notes = [n.bounding_box() for n in q.locator('.kg-callout-card-grey').all()]
                    outside = all((n['x'] + n['width'] <= box['x']) if lang == 'ar' else (n['x'] >= box['x'] + box['width']) for n in notes)
                    check(f'{lang}: the notes stand in the margin', len(notes) == 2 and outside, (box, notes))
                    check(f'{lang}: a blue card stays in the text', box['x'] < q.locator('.kg-callout-card-blue').bounding_box()['x'] < box['x'] + box['width'])
                if name == 'margin' and width == 390:
                    box = q.locator('.folio').first.bounding_box(); n = q.locator('.kg-callout-card-grey').first.bounding_box()
                    check(f'{lang}: on a phone the note is under its line', n['x'] >= box['x'] and n['x'] + n['width'] <= box['x'] + box['width'])
                if name == 'catchword' and width == 1366:
                    check(f'{lang}: the catchword leads to the next post', '/margin/' in (q.locator('.catchword').get_attribute('href') or ''))
                    dates = q.locator('.heading .when').inner_text()
                    check(f'{lang}: the Hijri date is ' + ('there' if lang == 'ar' else 'not there'), q.locator('.heading .hijri:visible').count() == (1 if lang == 'ar' else 0), dates)
                    check(f'{lang}: one kind of digits', not (re.search('[0-9]', dates) and re.search('[٠-٩]', dates)), dates)
                if name == 'members' and width == 1366:
                    check(f'{lang}: a visitor sees the gate and not the rest', q.locator('.gate').count() == 1 and ('الكشط' if lang == 'ar' else 'fibres') not in q.locator('.text').inner_text())
                picture(q, f'{lang}-{name}-{width}', full=not (name == 'cards' and width == 390) or True)

        q = page(390, lang)
        check(f'{lang} 390: the home page fits', q.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0)
        check(f'{lang} 390: the menu starts folded', not q.locator('.menu').is_visible())
        q.locator('.fold').click()
        check(f'{lang} 390: the menu opens', q.locator('.menu').is_visible() and q.locator('.fold').get_attribute('aria-expanded') == 'true')
        picture(q, f'{lang}-menu-390', full=False)
        q.locator('.fold').click(); picture(q, f'{lang}-home-390')
        small = [b for b in q.evaluate("[...document.querySelectorAll('button, .button, .menu a')].filter(e => e.offsetParent).map(e => [e.className, e.offsetWidth, e.offsetHeight])") if b[2] < 36]
        check(f'{lang} 390: buttons are large enough to press', not small, small)

    # the contrast of every text on two pages, in the light and in the dark
    contrast = """() => { const lum = c => { const v = c.map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
        const rgb = s => s.match(/[\\d.]+/g).map(Number); const bad = [];
        for (const e of document.querySelectorAll('body *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.offsetParent) continue;
            const layers = []; for (let b = e; b; b = b.parentElement) { const c = rgb(getComputedStyle(b).backgroundColor); layers.push(c); if (c[3] === undefined || c[3] === 1) break; }
            const bg = layers.reduceRight((under, c) => under.map((u, i) => u + (c[i] - u) * (c[3] === undefined ? 1 : c[3])), [255, 255, 255]);
            const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), c = lum(bg), r = (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
            if (r < 4.5) bad.push([e.tagName + '.' + e.className, r.toFixed(2)]); } return bad; }"""
    for path in ('/', '/margin/', '/cards/'):
        for scheme in ('light', 'dark'):
            q = page(1366, 'ar', path, scheme)
            low = q.evaluate(contrast); check(f'contrast of {path} in the {scheme}', not low, low[:8])
            if scheme == 'dark': picture(q, 'dark-' + (path.strip('/') or 'home'))

    # a reader without a mouse: the first press of Tab offers the way to the text, and each stop can be seen
    q = page(1366, 'ar', '/margin/')
    q.keyboard.press('Tab')
    check('Tab: the first stop leads to the text', (q.evaluate("document.activeElement.getAttribute('href')") or '').startswith('#'))
    blind = []
    for _ in range(12):
        q.keyboard.press('Tab')
        seen = q.evaluate("(() => { const e = document.activeElement, s = getComputedStyle(e); return e === document.body || e.tagName === 'IFRAME' || parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none' ? '' : e.outerHTML.slice(0, 80); })()")
        if seen: blind.append(seen)
    check('Tab: every stop has a ring', not blind, blind[:3])
    browser.close()

    # the engines of Firefox and of Safari
    for name in ('firefox', 'webkit'):
        browser = getattr(p, name).launch()
        for lang in ('ar', 'en'):
            for path in ('/', '/margin/', '/cards/'):
                for width in (1366, 390):
                    q = page(width, lang, path)
                    over = q.evaluate('document.documentElement.scrollWidth - innerWidth')
                    fonts = q.evaluate("[...document.fonts].filter(f => f.status === 'loaded').length")
                    check(f'{name} {lang} {width}: {path} answers, fits and has its typefaces', q.status == 200 and over <= 0 and fonts >= 2 and not q.errors, (q.status, over, fonts, q.errors))
                    picture(q, f'{name}-{lang}-{path.strip("/") or "home"}-{width}')
        browser.close()

print(f'{len(failed)} failed' if failed else f'all passed ({passed})')
sys.exit(1 if failed else 0)
