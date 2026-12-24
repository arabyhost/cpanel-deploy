// A real n8n with the package installed: every operation from the editor, with a picture of each
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:5678', OUT = '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad++; const l = `${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ' ' + more}`; console.log(l); fs.appendFileSync(OUT + '/report.txt', l + '\n'); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('n8n-browserId', 'test-1')); // the session belongs to the browser that opened it
const api = async (method, path, data) => {
  const r = await ctx.request.fetch(B + '/rest' + path, { method, data, headers: { 'browser-id': 'test-1' } });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status(), body: j };
};
const pw = 'Demo-' + Math.random().toString(36).slice(2) + 'A9';
let r = await api('POST', '/owner/setup', { email: 'demo@example.com', firstName: 'Demo', lastName: 'User', password: pw });
say(r.status === 200, 'the owner is set up', JSON.stringify(r.body).slice(0, 300));
r = await api('POST', '/credentials', { name: 'ArabyHost account', type: 'arabyHostDomainApi', data: { apiKey: 'ahdp_demo' } });
say(r.status === 200, 'the credential is saved', JSON.stringify(r.body).slice(0, 300));
const cred = r.body?.data?.id;
for (const [key, want] of [['ahdp_demo', 'OK'], ['ahdp_wrong', 'Error']]) {
  r = await api('POST', '/credentials/test', { credentials: { id: cred, name: 'ArabyHost account', type: 'arabyHostDomainApi', data: { apiKey: key } } });
  say(r.body?.data?.status === want, `the credential test says ${want} for ${key}`, JSON.stringify(r.body).slice(0, 300));
}
const list = (value) => ({ __rl: true, mode: 'list', value });
const owner = { ownerName: 'Omar Said', ownerEmail: 'omar@example.org', ownerPhoneCode: '+20', ownerPhone: '1001234567', ownerAddress: '12 Tahrir St', ownerCity: 'Cairo', ownerZip: '11511', ownerCountry: 'EG' };
const steps = [
  ['Check names', { resource: 'domain', operation: 'check', domains: 'nile-books.com, example.com, cedar.xyz' }],
  ['Register', { resource: 'domain', operation: 'register', newDomain: 'nile-books.com', years: 1, ...owner, additionalFields: { requestId: 'invoice-10452' } }],
  ['Renew', { resource: 'domain', operation: 'renew', domain: list('cedar-books.com'), years: 1 }],
  ['Transfer in', { resource: 'domain', operation: 'transfer', newDomain: 'old-name.org', transferCode: 'demo-Code-2', ...owner }],
  ['My domains', { resource: 'domain', operation: 'getAll', returnAll: true }],
  ['One domain', { resource: 'domain', operation: 'get', domain: list('nile-studio.net') }],
  ['Its owner', { resource: 'domain', operation: 'getOwner', domain: list('nile-studio.net') }],
  ['Change owner', { resource: 'domain', operation: 'updateOwner', domain: list('nile-studio.net'), ...owner }],
  ['Nameservers', { resource: 'domain', operation: 'updateNameservers', domain: list('cedar-books.com'), nameservers: ['ns1.example.net', 'ns2.example.net'] }],
  ['Privacy off', { resource: 'domain', operation: 'updatePrivacy', domain: list('cedar-books.com'), privacy: false }],
  ['Transfer code', { resource: 'domain', operation: 'getTransferCode', domain: list('cedar-books.com') }],
  ['Lock', { resource: 'domain', operation: 'lock', domain: list('cedar-books.com') }],
  ['Add record', { resource: 'dnsRecord', operation: 'create', domain: list('nile-studio.net'), type: 'MX', host: '@', value: 'mx2.nile-studio.net', priority: 20 }],
  ['Records', { resource: 'dnsRecord', operation: 'getAll', domain: list('nile-studio.net') }],
  ['Delete record', { resource: 'dnsRecord', operation: 'delete', domain: list('nile-studio.net'), record: list('a1') }],
  ['Orders', { resource: 'order', operation: 'getAll' }],
  ['One order', { resource: 'order', operation: 'get', order: list('381'), simplify: false }],
  ['Prices', { resource: 'price', operation: 'getAll', filters: { tld: 'com, net, org' } }],
  ['Account', { resource: 'account', operation: 'get' }],
  ['Refused', { resource: 'domain', operation: 'register', newDomain: 'example.com', years: 1, ...owner }],
];
const credentials = { arabyHostDomainApi: { id: cred, name: 'ArabyHost account' } };
const nodes = [{ id: 't', name: 'Start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 900], parameters: {} },
  ...steps.map(([name, parameters], i) => ({ id: 'n' + i, name, type: 'n8n-nodes-arabyhost.arabyHost', typeVersion: 1, position: [420 + 320 * (i % 4), 180 * Math.floor(i / 4) * 1.6 + 30 * (i % 4)], parameters, credentials, ...(name === 'Refused' ? { onError: 'continueRegularOutput' } : {}) }))];
// one after the other, each once, so that the order of the calls is known
const connections = {};
nodes.slice(0, -1).forEach((n, i) => (connections[n.name] = { main: [[{ node: nodes[i + 1].name, type: 'main', index: 0 }]] }));
nodes.slice(1).forEach((n) => (n.executeOnce = true));
r = await api('POST', '/workflows', { name: 'ArabyHost: every operation', nodes, connections, settings: { executionOrder: 'v1' }, active: false });
const wf = r.body?.data?.id;
say(!!wf, 'the workflow is saved', JSON.stringify(r.body).slice(0, 300));
const page = await ctx.newPage();
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const t = (id) => page.locator(`[data-test-id="${id}"]`);
await page.goto(`${B}/workflow/${wf}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('[data-test-id="canvas-node"]', { timeout: 60000 }).catch((e) => say(false, 'the canvas', String(e).slice(0, 200)));
await page.waitForTimeout(2500);
await page.keyboard.press('Escape');
await shot('00-canvas');
await t('execute-workflow-button').first().click();
await page.waitForTimeout(9000);
await shot('01-run');
r = await api('GET', `/executions?filter=${encodeURIComponent(JSON.stringify({ workflowId: wf }))}`);
const ex = r.body?.data?.results?.[0];
say(ex?.status === 'success', 'the workflow ran to its end', JSON.stringify(ex ?? r.body).slice(0, 500));
const opened = '[data-test-id="node-execute-button"], [data-test-id="node-parameters"]';
const ids = async (n) => fs.writeFileSync(`${OUT}/${n}.txt`, await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-test-id]')].filter((e) => e.offsetParent).map((e) => e.getAttribute('data-test-id') + ' :: ' + (e.innerText || '').trim().slice(0, 50).replace(/\n/g, ' | ')))].join('\n')));
const open = async (flow, id, name) => {
  await page.goto(`${B}/workflow/${flow}/${id}`, { waitUntil: 'domcontentloaded' });
  if (!(await page.waitForSelector(opened, { timeout: 9000 }).catch(() => null))) {
    await page.locator(`[data-test-id="canvas-node"]:has-text("${name}")`).first().dblclick({ timeout: 5000 });
    await page.waitForSelector(opened, { timeout: 9000 });
  }
  await page.waitForTimeout(900);
};
for (let i = 0; i < steps.length; i++) {
  const [name] = steps[i];
  const file = `1${String(i).padStart(2, '0')}-${name.toLowerCase().replace(/ /g, '-')}`;
  try {
    await open(wf, 'n' + i, name);
    await shot(file);
    if (!i) await ids('ids-ndv');
    if (name === 'Register') { await page.mouse.move(750, 600); await page.mouse.wheel(0, 900); await page.waitForTimeout(400); await shot(file + '-2'); }
  } catch (e) { say(false, 'open ' + name, String(e).slice(0, 200)); await shot(file + '-failed'); }
}
// the lists the pickers offer
for (const [i, field, want] of [[5, 'domain', 'cedar-books.com'], [14, 'record', 'mail.'], [16, 'order', '381']]) {
  try {
    await open(wf, 'n' + i, steps[i][0]);
    await page.locator(`[data-test-id="resource-locator-${field}"] [data-test-id="rlc-input"], [data-test-id="resource-locator-${field}"] input`).last().click();
    await page.waitForSelector('[data-test-id="rlc-item"]', { timeout: 8000 });
    await page.waitForTimeout(700);
    const items = await page.locator('[data-test-id="rlc-item"]').allInnerTexts();
    say(items.some((x) => x.includes(want)), `the ${field} list offers ${items.length}: ${items.slice(0, 4).join(' / ').replace(/\n/g, ' ')}`);
    await shot(`2-list-${field}`);
  } catch (e) { say(false, 'list of ' + field, String(e).slice(0, 200)); await shot(`2-list-${field}-failed`); await ids('ids-list-' + field); }
}
// the trigger, each of its events
r = await api('POST', '/workflows', { name: 'ArabyHost: trigger', connections: {}, settings: { executionOrder: 'v1' }, active: false,
  nodes: [['domainExpiring', 'Expiring'], ['domainStatusChanged', 'Status'], ['balanceLow', 'Balance']].map(([event, name], i) => ({ id: 'e' + i, name, type: 'n8n-nodes-arabyhost.arabyHostTrigger', typeVersion: 1, position: [0, 200 * i], credentials,
    parameters: { event, ...(event === 'domainExpiring' ? { days: 30 } : event === 'balanceLow' ? { amount: 1000 } : {}), pollTimes: { item: [{ mode: 'everyHour' }] } } })) });
const wt = r.body?.data?.id;
say(!!wt, 'the trigger workflow is saved', JSON.stringify(r.body).slice(0, 300));
for (const [i, name] of ['Expiring', 'Status', 'Balance'].entries()) {
  try {
    await open(wt, 'e' + i, name);
    if (!i) await ids('ids-trigger');
    await page.locator('[data-test-id="node-execute-button"]').first().click();
    await page.waitForTimeout(3500);
    await shot(`3-trigger-${name.toLowerCase()}`);
    const out = await page.locator('[data-test-id="output-panel"]').innerText().catch(() => '');
    say(/item/.test(out), `the trigger ${name} brings an example`, out.slice(0, 200).replace(/\n/g, ' '));
  } catch (e) { say(false, 'trigger ' + name, String(e).slice(0, 200)); await shot(`3-trigger-${name.toLowerCase()}-failed`); }
}
// the node as a tool of an AI agent, and how the editor lists it
r = await ctx.request.get(B + '/types/nodes.json');
const types = (await r.json()).filter((x) => /arabyhost/i.test(x.name));
fs.writeFileSync(OUT + '/types.json', JSON.stringify(types.map(({ name, displayName, group, usableAsTool, codex, documentationUrl, iconUrl, outputs, inputs }) => ({ name, displayName, group, usableAsTool, codex, documentationUrl, iconUrl, inputs, outputs })), null, 1));
say(types.some((x) => /Tool$/.test(x.name)), 'offered as a tool: ' + types.map((x) => x.name).join(', '));
try {
  await page.goto(`${B}/workflow/new`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-test-id="canvas-add-button"], [data-test-id="node-creator-plus-button"]').first().click({ timeout: 15000 });
  await page.waitForTimeout(900);
  await page.keyboard.type('ArabyHost', { delay: 40 });
  await page.waitForTimeout(1500);
  await shot('4-search');
  await page.locator('[data-test-id="node-creator-item-name"]', { hasText: /^ArabyHost$/ }).first().click();
  await page.waitForTimeout(1500);
  await shot('5-actions');
  await ids('ids-actions');
} catch (e) { say(false, 'the node panel', String(e).slice(0, 200)); await shot('4-search-failed'); }
// what the run really brought back
r = await api('GET', `/executions/${ex?.id}`);
fs.writeFileSync(OUT + '/run.json', typeof r.body?.data?.data === 'string' ? r.body.data.data : JSON.stringify(r.body).slice(0, 200000));
r = await api('GET', '/node-types' ).catch(() => ({}));
say(bad === 0, 'everything');
await browser.close();
process.exit(bad ? 1 : 0);
