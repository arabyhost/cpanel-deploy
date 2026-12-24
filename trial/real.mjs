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
await page.goto(`${B}/workflow/${wf}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.keyboard.press('Escape');
await shot('00-canvas');
await t('execute-workflow-button').first().click();
await page.waitForTimeout(9000);
await shot('01-run');
r = await api('GET', `/executions?filter=${encodeURIComponent(JSON.stringify({ workflowId: wf }))}`);
const ex = r.body?.data?.results?.[0];
say(ex?.status === 'success', 'the workflow ran to its end', JSON.stringify(ex ?? r.body).slice(0, 500));
for (let i = 0; i < steps.length; i++) {
  const [name] = steps[i];
  try {
    await page.goto(`${B}/workflow/${wf}/n${i}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(i ? 1500 : 3500);
    if (!(await t('ndv').count()) && !(await page.locator('[data-test-id="node-parameters"]').count())) {
      await page.locator(`[data-node-name="${name}"], [data-test-id="canvas-node"]:has-text("${name}")`).first().dblclick({ timeout: 4000 });
      await page.waitForTimeout(900);
    }
    await shot(`1${String(i).padStart(2, '0')}-${name.toLowerCase().replace(/ /g, '-')}`);
  } catch (e) { say(false, 'open ' + name, String(e).slice(0, 200)); }
}
fs.writeFileSync(OUT + '/ids.txt', await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-test-id]')].filter((e) => e.offsetParent).map((e) => e.getAttribute('data-test-id') + ' :: ' + (e.innerText || '').trim().slice(0, 50).replace(/\n/g, ' | ')))].join('\n')));
// what the run really brought back
r = await api('GET', `/executions/${ex?.id}`);
fs.writeFileSync(OUT + '/run.json', typeof r.body?.data?.data === 'string' ? r.body.data.data : JSON.stringify(r.body).slice(0, 200000));
r = await api('GET', '/node-types' ).catch(() => ({}));
say(bad === 0, 'everything');
await browser.close();
process.exit(bad ? 1 : 0);
