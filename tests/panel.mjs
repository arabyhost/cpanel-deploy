/*
 * Opens every built package in a real browser with a stand-in for each help desk's SDK, for the registries and for the
 * DNS, and reads the panel the way an agent does. Run `python3 build.py` first.
 *
 *   npm install playwright && npx playwright install chromium && node tests/panel.mjs
 *
 * CHROME sets another browser, SHOTS a folder for pictures, LIVE=1 also asks the real registries about real domains.
 * FDK=http://localhost:10001/iframe/agent opens the Freshdesk app as `fdk run` serves it, and only that one: this is how
 * Freshworks' own tool counts what the tests reach.
 */
import { createServer } from 'node:http';
import { cpSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').then((m) => m.chromium ? m : m.default);
const work = join(process.env.WORK || tmpdir(), 'helpdesk-domain-check-test');
const shots = process.env.SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

mkdirSync(work, { recursive: true });
const unpack = (zip, to) => execFileSync('python3', ['-c', 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', join(here, 'dist', zip), join(work, to)]);
unpack('arabyhost-domain-check-zoho-desk.zip', 'zoho');
unpack('arabyhost-domain-check-zendesk.zip', 'zendesk');
cpSync(join(here, 'dist/freshdesk'), join(work, 'freshdesk'), { recursive: true });
const fdk = process.env.FDK || '';

const server = createServer((request, answer) => {
  const path = new URL(request.url, 'http://x').pathname;
  try {
    let file = readFileSync(join(work, path));
    // Freshworks writes the address of its client into the page
    if (path === '/freshdesk/app/panel.html') { file = String(file).replace('{{{appclient}}}', 'https://cdn.freshdev.io/assets/app-client@2.js'); }
    answer.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(file);
  } catch { answer.writeHead(404).end(); }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const base = `http://127.0.0.1:${server.address().port}`;

// ── what the registries and the DNS answer ────────────────────────────────────────────────────────────────────────
const day = (n) => new Date(Date.now() + n * 86400000 + 3600000).toISOString();
const card = (name, ends, status = [], more = {}) => ({
  ldhName: name.toUpperCase(), status,
  events: [{ eventAction: 'registration', eventDate: '2014-03-09T10:00:00Z' }, ...(ends === null ? [] : [{ eventAction: 'expiration', eventDate: day(ends) }])],
  nameservers: [{ ldhName: 'NS1.EXAMPLE-DNS.NET' }, { ldhName: 'NS2.EXAMPLE-DNS.NET' }],
  entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', 'Example Registrar Ltd']]] }], ...more,
});
const REGISTRY = {
  'example.com': card('example.com', 212, ['client transfer prohibited']),
  'example.net': card('example.net', 11), 'example.org': card('example.org', -6, ['auto renew period']),
  'on-hold-example.com': card('on-hold-example.com', 300, ['client hold']), 'deleted-soon-example.com': card('deleted-soon-example.com', -40, ['redemption period', 'client hold']),
  'example.co.uk': card('example.co.uk', 90), 'no-dates-example.org': card('no-dates-example.org', null),
};
const good = { A: ['192.0.2.10'], MX: ['20 alt.aspmx.l.google.com.', '10 aspmx.l.google.com.'], TXT: ['v=spf1 include:_spf.google.com ~all', 'google-site-verification=x'], NS: ['ns1.example-dns.net.', 'ns2.example-dns.net.'], D: ['v=DMARC1; p=reject; rua=mailto:a@example.com'] };
const ZONES = {
  'example.com': good, 'example.co.uk': good, 'on-hold-example.com': null, 'deleted-soon-example.com': null, 'no-dates-example.org': good, 'no-registry-example.eg': { ...good, MX: ['0 mail.no-registry-example.eg.'] },
  'example.net': { ...good, TXT: ['v=spf1 a ~all', '"v=spf1 mx " "~all"'], D: [] }, 'example.org': { ...good, MX: ['0 .'], A: [] }, 'dns-only-example.com': good,
};
const NUMBER = { A: 1, NS: 2, MX: 15, TXT: 16 };
function dns(url) {
  let name = url.searchParams.get('name'), type = url.searchParams.get('type'), part = type;
  if (name.startsWith('_dmarc.')) { name = name.slice(7); part = 'D'; }
  const zone = ZONES[name];
  return zone ? { Status: 0, Answer: [{ name, type: 5, data: 'an.alias.' }, ...(zone[part] || []).map((data) => ({ name, type: NUMBER[type], data }))] } : { Status: 3 };
}
const SDK = {
  zoho: (who) => `window.ZOHODESK = { extension: { onload: () => Promise.resolve({ locale: '${who.locale}' }) }, get: () => Promise.resolve({ status: 'success', 'ticket.email': '${who.email}' }) };`,
  zendesk: (who) => `window.heights = []; window.ZAFClient = { init: () => ({ on() {}, get: () => Promise.resolve({ 'currentUser.locale': '${who.locale}', 'ticket.requester.email': '${who.email}' }), invoke: (n, s) => { window.heights.push(s.height); return Promise.resolve(); } }) };`,
  freshdesk: (who) => `window.who = { id: 104, email: '${who.email}' };
    window.app = { initialized: () => Promise.resolve({
      events: { on: (name, then) => { window.activate = then; } },
      data: { get: (name) => Promise.resolve({
        loggedInUser: { loggedInUser: { contact: { language: '${who.locale}' } } },
        ticket: { ticket: { id: window.who.id, subject: 'Our site' } }, requester: { requester: { email: window.who.email } }
      }[name]) }
    }) };`,
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let passed = 0;
const failed = [];
const check = (name, truth) => { truth ? passed++ : failed.push(name); };

for (const desk of fdk ? ['freshdesk'] : ['zoho', 'zendesk', 'freshdesk']) {
  const address = fdk || `${base}/${{ zoho: 'zoho/app', zendesk: 'zendesk/assets', freshdesk: 'freshdesk/app' }[desk]}`;
  const allowed = desk === 'zoho' ? JSON.parse(readFileSync(join(work, 'zoho/plugin-manifest.json'), 'utf8')).cspDomains['connect-src'] : null;
  const open = async (who, { down = false, live = false } = {}) => {
    const context = await browser.newContext({ viewport: { width: 340, height: 620 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.asked = [];
    page.on('pageerror', (e) => failed.push(`${desk}: ${e.message}`));
    await page.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname), async (route) => {
      const url = new URL(route.request().url());
      if (/zohocdn\.com|zdassets\.com|cdn\.freshdev\.io/.test(url.hostname)) { return route.fulfill({ contentType: 'text/javascript', body: SDK[desk](who) }); }
      page.asked.push(url.href);
      if (allowed && !allowed.includes(url.origin)) { failed.push(`zoho: ${url.origin} is asked but not in the manifest`); }
      if (live) { return route.continue(); }
      const headers = { 'access-control-allow-origin': '*' };
      if (url.hostname === 'dns.google') { return route.fulfill({ json: dns(url), headers }); }
      if (down) { return route.fulfill({ status: 503, body: '', headers }); }
      const found = REGISTRY[url.pathname.split('/domain/')[1]];
      return found ? route.fulfill({ json: found, headers }) : route.fulfill({ status: 404, json: { errorCode: 404 }, headers });
    });
    await page.goto(`${address}/panel.html`);
    return page;
  };
  const shot = async (page, name) => { if (shots) { writeFileSync(join(shots, `${desk}-${name}.png`), await page.screenshot({ fullPage: true })); } };
  const ready = (page) => page.waitForSelector('#facts:not([hidden])');
  const ask = async (page, name) => { await page.fill('#domain', name); await page.click('button[type=submit]'); await ready(page); return (await page.locator('#app').innerText()).replace(/[\u2066\u2069]/g, ''); };

  let page = await open({ locale: 'en-US', email: 'mona@mail.example.com' });
  await ready(page);
  let text = (await page.locator('#app').innerText()).replace(/[\u2066\u2069]/g, '');
  check(`${desk}: the domain comes from the customer's address`, await page.inputValue('#domain') === 'example.com');
  check(`${desk}: days left`, text.includes('212 days left') && await page.locator('#ends').getAttribute('class') === 'ends fine');
  check(`${desk}: no false alarm`, await page.locator('#warnings li').count() === 0);
  check(`${desk}: registrar, mail service, sender`, text.includes('Example Registrar Ltd') && text.includes('Google Workspace') && text.includes('SPF is set · DMARC refuses fakes') && text.includes('9 March 2014'));
  check(`${desk}: only the registry and the DNS are asked`, page.asked.every((u) => /^https:\/\/(dns\.google|rdap\.verisign\.com)\//.test(u)));
  await shot(page, 'en-fine');
  const box = await page.evaluate(() => { let kept = ''; const real = document.execCommand; document.execCommand = () => { kept = document.activeElement.value; return true; }; document.getElementById('copy').click(); document.execCommand = real; return kept; });
  check(`${desk}: the note's text`, box.startsWith('example.com\nRegistered until ') && box.includes('Registrar: Example Registrar Ltd') && !/[\u2066\u2069]/.test(box) && await page.locator('#copy').innerText() === 'Copied');

  text = await ask(page, 'https://www.example.net/contact?x=1');
  check(`${desk}: a renewal that is near`, text.includes('11 days left') && text.includes('Renewal is due soon') && text.includes('More than one SPF record') && text.includes('No DMARC record') && await page.inputValue('#domain') === 'example.net');
  await shot(page, 'en-soon');
  text = await ask(page, 'someone@example.org');
  check(`${desk}: a domain that ended`, text.includes('6 days ago') && text.includes('The domain has expired') && text.includes('No mail server') && text.includes('No address for a site'));
  text = await ask(page, 'on-hold-example.com');
  check(`${desk}: on hold`, text.includes('switched the domain off') && text.includes('no DNS records'));
  text = await ask(page, 'deleted-soon-example.com');
  check(`${desk}: about to be deleted`, text.includes('about to be deleted') && !text.includes('switched the domain off'));
  text = await ask(page, 'shop.example.co.uk');
  check(`${desk}: two-part endings`, await page.inputValue('#domain') === 'example.co.uk' && text.includes('90 days left'));
  text = await ask(page, 'no-dates-example.org');
  check(`${desk}: a registry without dates`, !text.includes('left') && text.includes('Example Registrar Ltd'));
  text = await ask(page, 'no-registry-example.eg');
  check(`${desk}: an ending without a registry service`, text.includes('.eg registry has no public lookup') && text.includes('mail.no-registry-example.eg'));
  text = await ask(page, 'free-example.com');
  check(`${desk}: a free name`, text.includes('is not registered') && await page.locator('#copy').isHidden());
  text = await ask(page, 'dns-only-example.com');
  check(`${desk}: DNS alive but unknown to the registry is not called free`, text.includes('gave no answer') && !text.includes('not registered'));
  await page.fill('#domain', 'hello world'); await page.click('button[type=submit]');
  check(`${desk}: not a domain`, (await page.locator('#note').innerText()).includes('not a domain'));

  page = await open({ locale: 'ar', email: 'mona@gmail.com' });
  await page.waitForSelector('#note:not([hidden])');
  check(`${desk}: a shared mail service is not checked`, (await page.locator('#note').innerText()).includes('gmail.com') && page.asked.length === 0);
  text = await ask(page, 'example.net');
  check(`${desk}: Arabic`, text.includes('باقٍ 11 يومًا') && await page.evaluate(() => getComputedStyle(document.body).direction) === 'rtl');
  await shot(page, 'ar-soon');
  check(`${desk}: the Arabic date keeps its order`, !/[\u2066-\u2069]/.test(await page.locator('#when').textContent()));
  text = await ask(page, 'example.org');
  check(`${desk}: Arabic plural`, text.includes('منذ 6 أيام'));
  page = await open({ locale: 'fr', email: 'a@example.com' }, { down: true });
  await ready(page);
  check(`${desk}: a registry that is down`, (await page.locator('#app').innerText()).includes("n'a pas répondu"));
  await shot(page, 'fr-silent');
  check(`${desk}: nothing runs over the side`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

  if (desk === 'freshdesk') {
    page = await open({ locale: 'en', email: 'mona@example.com' });
    await ready(page);
    const goTo = (id, email) => page.evaluate(([i, e]) => { window.who = { id: i, email: e }; window.activate(); }, [id, email]);
    const asked = page.asked.length;
    await goTo(104, 'mona@example.com');
    await page.waitForTimeout(150);
    check('freshdesk: the same ticket is not asked about again', page.asked.length === asked && await page.locator('#facts').isVisible());
    await goTo(105, 'sami@example.net');
    await page.waitForFunction(() => document.getElementById('domain').value === 'example.net' && !document.getElementById('facts').hidden);
    check('freshdesk: the next ticket has its own domain', (await page.locator('#app').innerText()).replace(/[\u2066\u2069]/g, '').includes('11 days left'));
    await goTo(106, 'someone@gmail.com');
    await page.waitForSelector('#note:not([hidden])');
    check('freshdesk: nothing of the last ticket stays', await page.locator('#facts').isHidden() && await page.inputValue('#domain') === '');
    await goTo(107, 'mona@example.com'); await goTo(108, '');
    await page.waitForTimeout(400);
    check('freshdesk: a late answer is not shown at the next ticket', await page.locator('#facts').isHidden() && (await page.locator('#note').innerText()).startsWith('Write a domain'));
  }

  if (process.env.LIVE && desk === 'zoho') {
    page = await open({ locale: 'en', email: '' }, { live: true });
    for (const name of ['arabyhost.com', 'arabybot.com', 'wikipedia.org', 'gov.uk', 'eg']) {
      if (name === 'eg') { continue; }
      console.log('LIVE', (await ask(page, name)).replace(/\n+/g, ' | ').slice(0, 330));
    }
  }
}

await browser.close();
server.close();
console.log(`${passed} checks passed`);
if (failed.length) { console.error('FAILED\n' + failed.join('\n')); process.exit(1); }
