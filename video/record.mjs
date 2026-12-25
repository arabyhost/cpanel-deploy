// One continuous take: install from npm, credential, domains and DNS from the editor, the trigger, and the node as an agent's tool
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:5678', OUT = '/tmp/shots', KEY = process.env.TEST_KEY, W = 1600, H = 900;
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync('/tmp/frames', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t0 = Date.now();
const log = (m) => { const l = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`; console.log(l); fs.appendFileSync(OUT + '/steps.log', l + '\n'); };
// a visible pointer: a headless browser draws none
const CURSOR = `
(() => {
  const mk = () => {
    if (document.getElementById('__demo_cursor')) return;
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 2 L2 18 L6.5 14 L9.5 20.5 L12.5 19.2 L9.6 12.8 L15.5 12.8 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    const ring = document.createElement('div');
    ring.id = '__demo_ring';
    ring.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:2px solid rgba(255,109,0,.85);z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .35s, transform .35s;';
    document.documentElement.appendChild(c);
    document.documentElement.appendChild(ring);
    window.addEventListener('mousemove', e => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
    window.addEventListener('mousedown', e => {
      ring.style.transition = 'none'; ring.style.opacity = '1';
      ring.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px) scale(.6)';
      requestAnimationFrame(() => { ring.style.transition = 'opacity .45s, transform .45s'; ring.style.opacity = '0'; ring.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px) scale(1.5)'; });
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mk); else mk();
})();`;
const browser = await chromium.launch({ args: ['--lang=en-US', `--window-size=${W},${H}`] });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.addInitScript(() => localStorage.setItem('n8n-browserId', 'demo-1'));
const api = async (method, path, data) => { const r = await ctx.request.fetch(B + '/rest' + path, { method, data, headers: { 'browser-id': 'demo-1' } }); return { status: r.status(), body: await r.json().catch(() => ({})) }; };
const r0 = await api('POST', '/owner/setup', { email: 'demo@example.com', firstName: 'Demo', lastName: 'User', password: 'Demo-' + Math.random().toString(36).slice(2) + 'A9' });
log('owner ' + r0.status);
const r1 = await api('POST', '/credentials', { name: 'Local model', type: 'ollamaApi', data: { baseUrl: 'http://172.17.0.1:11434' } });
log('model credential ' + r1.status);
await ctx.addInitScript({ content: CURSOR });
const page = await ctx.newPage();
const PATIENCE = process.env.REHEARSE ? 9000 : 20000;
page.setDefaultTimeout(PATIENCE);

let cdp, frames = [], pos = { x: W / 2, y: H / 2 }, recording = false;
async function startCapture() {
  cdp = await ctx.newCDPSession(page);
  cdp.on('Page.screencastFrame', async (f) => {
    try {
      const file = `/tmp/frames/${String(frames.length).padStart(6, '0')}.jpg`;
      fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, ts: f.metadata.timestamp });
      await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
    } catch { /* the page is closing */ }
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  recording = true; t0 = Date.now();
}
async function stopCapture() {
  if (!recording) return; recording = false;
  const end = Date.now() / 1000;
  await cdp.send('Page.stopScreencast').catch(() => {});
  fs.writeFileSync('/tmp/frames/frames.json', JSON.stringify({ frames, end }));
}
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
async function moveTo(x, y) {
  const dx = x - pos.x, dy = y - pos.y, n = Math.max(8, Math.min(30, Math.round(Math.hypot(dx, dy) / 30)));
  for (let i = 1; i <= n; i++) { const k = ease(i / n); await page.mouse.move(pos.x + dx * k, pos.y + dy * k); await sleep(12); }
  pos = { x, y };
}
const q = (sel) => page.locator(typeof sel === 'string' && /^[\w-]+$/.test(sel) ? `[data-test-id="${sel}"]` : sel).locator('visible=true').first();
async function click(what, { after = 350, before = 160, dx, dy, timeout = PATIENCE } = {}) {
  const el = typeof what === 'string' ? q(what) : what;
  await el.waitFor({ state: 'visible', timeout });
  await el.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 20) e.scrollIntoView({ block: 'center' }); });
  await sleep(110);
  const b = await el.boundingBox();
  await moveTo(b.x + (dx ?? b.width / 2), b.y + (dy ?? b.height / 2));
  await sleep(before); await page.mouse.down(); await sleep(60); await page.mouse.up(); await sleep(after);
}
async function hover(what, ms) { const el = typeof what === 'string' ? q(what) : what; await el.waitFor({ state: 'visible' }); const b = await el.boundingBox(); await moveTo(b.x + b.width / 2, b.y + Math.min(b.height / 2, 200)); await sleep(ms); }
const type = (text, delay = 38) => page.keyboard.type(text, { delay });
const named = (sel, text) => page.locator(`[data-test-id="${sel}"]`).filter({ hasText: new RegExp('^\\s*' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).locator('visible=true').first();
const option = (text) => page.locator('.el-select-dropdown__item, [role=option]').locator('visible=true').filter({ hasText: text }).first();
async function fill(name, text, speed = 38) {
  await click(page.locator(`[data-test-id="parameter-input-${name}"] input, [data-test-id="parameter-input-${name}"] textarea`).locator('visible=true').first(), { after: 80, before: 90 });
  await page.keyboard.press('Control+A'); await type(text, speed); await sleep(130);
}
async function choose(name, text) {
  for (let i = 0; i < 3; i++) {
    await click(`parameter-input-${name}`, { after: 500 });
    if (await option(text).isVisible().catch(() => false)) { await click(option(text), { after: 450 }); return; }
  }
  throw new Error('no list for ' + name);
}
async function execute() {
  await click('node-execute-button', { after: 250 });
  await page.waitForFunction(() => { const o = document.querySelector('[data-test-id=output-panel]'); return o && /\d+ items?/.test(o.innerText) && !/Executing/.test(o.innerText); }, null, { timeout: 45000 });
  await sleep(500);
}
const picture = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const closeNdv = () => click('ndv-close-button', { after: 700 });
async function pickAction(action) {
  await type('ArabyHost', 60); await sleep(900);
  await click(named('node-creator-item-name', 'ArabyHost'), { after: 1100 });
  if (!(await named('node-creator-item-name', action).isVisible().catch(() => false))) await click(page.locator('[data-test-id="node-creator-category-item"]').filter({ hasText: 'Actions' }).first(), { after: 900 });
  await click(named('node-creator-item-name', action), { after: 1300 });
  await q('ndv').waitFor();
}
async function addAfterLast(action) {
  await click('zoom-to-fit', { after: 700 });
  let best = null, bx = -1;
  for (const p of await page.locator('[data-test-id="canvas-handle-plus"]').all()) { const b = await p.boundingBox(); if (b && b.x > bx && b.x < W - 40) { bx = b.x; best = p; } }
  if (!best) throw new Error('no plus on screen');
  await click(best, { after: 600 }); await pickAction(action);
}
async function fromList(name, text) {
  await click(page.locator(`[data-test-id="resource-locator-${name}"] [data-test-id="rlc-input"], [data-test-id="resource-locator-${name}"] input`).last(), { after: 500 });
  const item = page.locator('[data-test-id="rlc-item"]').filter({ hasText: text }).first();
  await item.waitFor({ state: 'visible' }); await sleep(700); await click(item, { after: 500 });
}
async function newWorkflow() {
  for (const el of [q('new-workflow-card'), page.locator('[data-test-id^="add-resource-workflow"]').locator('visible=true').first(), page.getByRole('button', { name: /create workflow|new workflow|start from scratch/i }).locator('visible=true').first()]) {
    if (await el.isVisible().catch(() => false)) { await click(el, { after: 1500 }); break; }
  }
  await q('canvas-add-button').waitFor();
}

let code = 0;
const ids = (n) => page.evaluate(() => [...new Set([...document.querySelectorAll('[data-test-id]')].filter((e) => e.offsetParent).map((e) => e.getAttribute('data-test-id') + ' :: ' + (e.innerText || '').trim().slice(0, 60).replace(/\n/g, ' | ')))].join('\n')).then((x) => fs.writeFileSync(`${OUT}/ids-${n}.txt`, x)).catch(() => {});
async function part(name, run) {
  try { await run(); log('done: ' + name); } catch (e) {
    code = 1; log(`FAILED ${name}: ` + e.message.slice(0, 400).replace(/\n/g, ' ')); await picture('fail-' + name).catch(() => {}); await ids(name);
    if (!process.env.REHEARSE) throw e;
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(400); }
    if (/install|domains|trigger/.test(name)) { await page.goto(B + '/home/workflows', { waitUntil: 'networkidle' }).catch(() => {}); await picture('home'); await ids('home'); }
  }
}
try {
  await page.goto(B + '/home/workflows', { waitUntil: 'networkidle' }); await sleep(1500);
  await page.mouse.move(pos.x, pos.y);
  await startCapture(); log('start'); await sleep(1200);

  // 1. the package from npm
  await part('install', async () => {
  await click('main-sidebar-settings', { after: 900 });
  if (!/settings/.test(page.url())) { await picture('settings-menu'); await click(page.getByText('Settings', { exact: true }).locator('visible=true').first(), { after: 900 }); }
  await click('settings-community-nodes', { after: 1000 });
  await click(page.getByRole('button', { name: /install a community node/i }).first(), { after: 700 });
  await click('package-name-input', { after: 150 }); await type('n8n-nodes-arabyhost', 60); await sleep(350);
  await click('user-agreement-checkbox', { after: 300 });
  await click('install-community-package-button', { after: 300 });
  await q('community-package-card').waitFor({ timeout: 150000 });
  await page.locator('[data-test-id="package-name-input"]').waitFor({ state: 'hidden', timeout: 60000 }); await sleep(700);
  await hover('community-package-card', 2200); await picture('01-installed'); log('installed');
  for (let i = 0; i < 3 && page.url().includes('/settings'); i++) await click('settings-back', { dx: 45, after: 1200 });
  });

  // 2. a workflow, the node, and its credential
  await part('credential', async () => {
  await newWorkflow();
  await click('canvas-add-button', { after: 600 }); await pickAction('Check domain availability'); log('first node');
  await picture('02-ndv');
  await click(page.locator('[data-test-id="node-credentials-empty-state"] button, [data-test-id="setup-credential-button"]').locator('visible=true').first(), { after: 900 });
  await picture('03-credential');
  await click(page.locator('[data-test-id="credential-edit-dialog"] input[type=password], [data-test-id="editCredential-modal"] input[type=password]').first(), { after: 150 });
  await type(KEY, 40); await sleep(350);
  await click('credential-save-button', { after: 300 });
  await page.locator('[data-test-id="credential-save-button"]').waitFor({ state: 'hidden', timeout: 30000 }); await sleep(900);
  await click('credential-edit-button', { after: 700 });
  await q('credentials-config-container-test-success').waitFor({ timeout: 30000 }); await sleep(500);
  await hover('credentials-config-container-test-success', 1800); await picture('04-tested'); log('credential tested');
  await click('dialog-close-button', { after: 800 });
  });

  // 3. which names are free
  await part('check', async () => {
  await fill('domains', 'nile-books.com');
  await execute(); await hover('output-panel', 2600); await picture('05-check'); log('checked'); await closeNdv();
  });

  // 4. register one of them
  await part('register', async () => {
  await addAfterLast('Register domain');
  await fill('newDomain', 'nile-books.com');
  for (const [n, v] of [['ownerName', 'Omar Said'], ['ownerEmail', 'omar@example.org'], ['ownerPhoneCode', '+20'], ['ownerPhone', '1001234567'], ['ownerAddress', '12 Tahrir St'], ['ownerCity', 'Cairo'], ['ownerZip', '11511'], ['ownerCountry', 'EG']]) await fill(n, v, 26);
  await execute(); await hover('output-panel', 2600); await picture('06-register'); log('registered'); await closeNdv();
  });

  // 5. a DNS record on a name of the account, chosen from the node's own list, and the whole zone after it
  await part('record', async () => {
  await addAfterLast('Create DNS record');
  await fromList('domain', 'example.net');
  await choose('type', 'A');
  await fill('host', 'shop'); await fill('value', '203.0.113.10');
  await execute(); await hover('output-panel', 2200); await picture('07-record'); log('record added'); await closeNdv();
  await addAfterLast('Get many DNS records');
  await fromList('domain', 'example.net');
  await execute(); await hover('output-panel', 2600); await picture('08-records'); log('records read'); await closeNdv();
  });
  await part('domains', async () => { await click('zoom-to-fit', { after: 2000 }); await picture('10-canvas'); });

  // 7. the trigger
  await part('trigger', async () => {
  await click('project-home-menu-item', { after: 1500 });
  if (await page.getByRole('button', { name: /leave without saving|discard/i }).isVisible().catch(() => false)) { await picture('leave'); await click(page.getByRole('button', { name: /leave without saving|discard/i }), { after: 900 }); }
  await newWorkflow();
  await click('canvas-add-button', { after: 600 }); await type('ArabyHost', 60); await sleep(900);
  await click(named('node-creator-item-name', 'ArabyHost'), { after: 1100 });
  await click(named('node-creator-item-name', 'On domain expiring soon'), { after: 1500 });
  await q('ndv').waitFor();
  await click('node-execute-button', { after: 300 });
  await page.waitForFunction(() => /\d+ items?/.test(document.querySelector('[data-test-id=output-panel]')?.innerText || ''), null, { timeout: 30000 });
  await sleep(400); await hover('output-panel', 2400); await picture('11-trigger'); log('trigger'); await closeNdv();
  });

  // 8. the node as a tool of an AI agent, with a small model on this machine
  await part('agent', async () => {
  await click('project-home-menu-item', { after: 1500 });
  if (await page.getByRole('button', { name: /leave without saving|discard/i }).isVisible().catch(() => false)) await click(page.getByRole('button', { name: /leave without saving|discard/i }), { after: 900 });
  await newWorkflow();
  await click('canvas-add-button', { after: 600 }); await type('AI Agent', 60); await sleep(1000);
  await click(named('node-creator-item-name', 'AI Agent'), { after: 1800 });
  await q('ndv').waitFor(); await picture('12-agent');
  await click('add-subnode-ai_languageModel-0', { after: 800 }); await type('Ollama', 60); await sleep(900);
  await click(named('node-creator-item-name', 'Ollama Chat Model'), { after: 1800 }); await picture('13-model');
  await click('parameter-input-model', { after: 1200 });
  await click(option(process.env.MODEL), { after: 700 }); await closeNdv(); log('model set');
  if (await q('ndv').isVisible().catch(() => false)) await closeNdv();
  await click('zoom-to-fit', { after: 700 });
  await click('[data-handleid="inputs/ai_tool/0"] [data-test-id="canvas-handle-plus-wrapper"]', { after: 800 });
  await type('ArabyHost', 60); await sleep(900);
  await click(named('node-creator-item-name', 'ArabyHost Tool'), { after: 1700 });
  await q('ndv').waitFor(); await picture('14-tool');
  await choose('operation', 'Get Many'); await sleep(700); await picture('15-tool-set'); await closeNdv(); log('tool set');
  await picture('16-agent-canvas');
  await click(page.getByRole('button', { name: 'Open chat' }).first(), { after: 900 });
  await click(page.locator('[data-test-id="canvas-chat"] textarea').first(), { after: 200 });
  const chat = () => page.evaluate(() => document.querySelector('[data-test-id=canvas-chat]')?.innerText || '');
  const full = (s) => /example\.net/.test(s) && /nile-books\.com/.test(s);
  await type('Use the ArabyHost tool: which domains do I own, and on what date does each one expire?', 34); await sleep(300);
  await page.keyboard.press('Enter'); log('asked');
  for (let round = 0; round < 2; round++) {
    const from = Date.now();
    for (let quiet = 0, last = ''; Date.now() - from < 95000 && quiet < 5;) { await sleep(1000); const s = await chat(); const run = await page.locator('[data-test-id="stop-execution-button"]').locator('visible=true').count(); quiet = !run && s === last && Date.now() - from > 6000 ? quiet + 1 : 0; last = s; if (full(s) && quiet >= 2) break; }
    if (full(await chat())) { log('full answer'); break; }
    if (round) { code = 1; log('no full answer'); break; }
    await click(page.locator('[data-test-id="canvas-chat"] textarea').first(), { after: 200 }); await type('Call the ArabyHost tool and list them with their dates.', 34); await page.keyboard.press('Enter'); log('asked again');
  }
  await sleep(1200); log('answered'); await picture('17-answer');
  let grip = null;
  for (const h of await page.locator('[data-test-id="resize-handle"]').all()) { const b = await h.boundingBox(); if (b && b.width > 900 && b.y > H * 0.4) { grip = b; break; } }
  if (grip) { await moveTo(W * 0.55, grip.y + 2); await sleep(250); await page.mouse.down(); await sleep(120); await moveTo(W * 0.55, 230); await sleep(200); await page.mouse.up(); await sleep(700); }
  await moveTo(W * 0.15, H * 0.2); await sleep(5000); log('end');
  });
} catch (e) { code = 1; log('FAILED: ' + e.message.slice(0, 600)); await picture('fail').catch(() => {});
  fs.writeFileSync(OUT + '/fail-ids.txt', await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-test-id]')].filter((e) => e.offsetParent).map((e) => e.getAttribute('data-test-id') + ' :: ' + (e.innerText || '').trim().slice(0, 60).replace(/\n/g, ' | ')))].join('\n')).catch(() => '')); }
await stopCapture(); await picture('last').catch(() => {});
await browser.close(); process.exit(code);
