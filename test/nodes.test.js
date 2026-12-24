'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { context, pollContext, create } = require('./harness.js');
const { ArabyHost } = require('../dist/nodes/ArabyHost/ArabyHost.node.js');
const { ArabyHostTrigger } = require('../dist/nodes/ArabyHostTrigger/ArabyHostTrigger.node.js');
const pkg = require('../package.json');

const node = new ArabyHost();
const trigger = new ArabyHostTrigger();
const run = async (ctx) => (await node.execute.call(ctx))[0].map((x) => x.json);
const owner = {
  ownerName: 'Omar Said', ownerEmail: 'omar@example.org', ownerPhoneCode: '+20', ownerPhone: '1001234567',
  ownerAddress: '12 Tahrir St', ownerCity: 'Cairo', ownerZip: '11511', ownerCountry: 'eg',
};
const register = (more = {}) => ({ resource: 'domain', operation: 'register', newDomain: 'Nile-Books.com ', years: 1, ...owner, ...more });

test('check: names in any shape, each its own item, twice the same name once', async () => {
  const ctx = context({ resource: 'domain', operation: 'check', domains: 'New-Shop.com, example.com\nnew-shop.com  a.xyz' });
  const rows = await run(ctx);
  assert.deepEqual(rows.map((r) => [r.domain, r.available, r.reason]), [['new-shop.com', true, null], ['example.com', false, 'not_available'], ['a.xyz', false, 'tld_unsupported']]);
  assert.equal(rows[0].price.register, '13.37');
});

test('check: an empty field and more than 50 names stop with a hint, before any call', async () => {
  for (const domains of [' , ', Array.from({ length: 51 }, (_, i) => `a${i}.com`).join(' ')]) {
    const ctx = context({ resource: 'domain', operation: 'check', domains });
    await assert.rejects(run(ctx), (e) => /1 to 50/.test(e.description));
    assert.equal(ctx.sent.length, 0);
  }
});

test('register: the owner, the default privacy and an ID of our own; ten flat fields come out', async () => {
  const ctx = context(register());
  const [out] = await run(ctx);
  const { body, timeout, method, url } = ctx.sent[0];
  assert.deepEqual([method, url, timeout], ['POST', '/domains', 90000]);
  assert.match(body.request_id, /^n8n-[0-9a-f]{40}$/);
  assert.deepEqual({ ...body, request_id: 0 }, {
    domain: 'nile-books.com', years: 1, request_id: 0,
    contact: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' },
  });
  assert.equal(Object.keys(out).length, 10);
  assert.deepEqual([out.domain, out.status, out.charged, out.currency, out.balance], ['nile-books.com', 'done', '13.37', 'USD', '236.63']);
});

test('register: a lost answer is asked again with the same ID, and the domain is bought once', async () => {
  const ctx = context(register(), { drops: [true, true, false] });
  const [out] = await run(ctx);
  assert.equal(out.status, 'done');
  assert.equal(ctx.sent.length, 3);
  assert.equal(new Set(ctx.sent.map((s) => s.body.request_id)).size, 1);
  assert.equal(ctx.api.db.orders.length, 1);
  assert.equal(ctx.api.db.balance.toFixed(2), '236.63');
});

test('register: three lost answers say where to look; a second run of the same execution still buys once', async () => {
  const api = create();
  await assert.rejects(run(context(register(), { api, drops: [true, true, true] })), (e) => /Get Many/.test(e.description));
  await run(context(register(), { api }));
  assert.equal(api.db.orders.length, 1);
});

test('own IDs differ by domain and by execution, so a loop with one item at a time works', async () => {
  const api = create();
  const id = async (newDomain, execution) => {
    const ctx = context(register({ newDomain }), { api, execution });
    await run(ctx).catch(() => {});
    return ctx.sent[0].body.request_id;
  };
  const ids = [await id('a.com', '7'), await id('b.com', '7'), await id('a.com', '8')];
  assert.equal(new Set(ids).size, 3);
});

test('register: optional fields travel only when set', async () => {
  const ctx = context(register({ simplify: false, additionalFields: { requestId: 'invoice-9', privacy: false, emailVerified: true, nameservers: ['NS1.host.com, ns2.host.com'] } }));
  const [out] = await run(ctx);
  const { body } = ctx.sent[0];
  assert.deepEqual([body.request_id, body.privacy, body.contact.email_verified, body.nameservers], ['invoice-9', false, true, ['ns1.host.com', 'ns2.host.com']]);
  assert.equal(out.order.request_id, 'invoice-9');
});

test('refusals: the code and message of the API, and what to do next', async () => {
  const cases = [
    [register({ ownerCity: '' }), /^invalid_request: /, /contact\.city: The contact\.city field is required/],
    [register({ newDomain: 'example.com' }), /^not_available: /, /docs/],
    [register({ years: 100 }), /^insufficient_balance: /, /costs 1337\.00 USD and your balance is 250\.00 USD/],
    [{ resource: 'domain', operation: 'get', domain: 'other.com' }, /^domain_not_found: /, /Get Many/],
    [{ resource: 'domain', operation: 'updateNameservers', domain: 'cedar-books.com', nameservers: ['ns1.x.com'] }, /^invalid_dns: /, /nameservers/],
    [{ resource: 'dnsRecord', operation: 'create', domain: 'cedar-books.com', type: 'A', host: '@', value: '203.0.113.9' }, /^dns_not_active: /, /own nameservers/],
  ];
  for (const [params, message, hint] of cases) {
    await assert.rejects(run(context(params)), (e) => message.test(e.message) && hint.test(e.description), JSON.stringify(params));
  }
});

test('a wrong key says so', async () => {
  const api = create();
  const ctx = context({ resource: 'account', operation: 'get' }, { api: { db: api.db, answer: (r) => api.answer({ ...r, key: 'x' }) } });
  await assert.rejects(run(ctx), (e) => /^invalid_key/.test(e.message) && e.httpCode === '401' && /credential/.test(e.description));
});

test('continue on fail: the refused item becomes an error item and the others go on', async () => {
  const ctx = context({ resource: 'domain', operation: 'get', domain: (i) => ['cedar-books.com', 'other.com', 'nile-studio.net'][i] }, { items: [{ json: {} }, { json: {} }, { json: {} }], continueOnFail: true });
  const [out] = await node.execute.call(ctx);
  assert.deepEqual(out.map((x) => x.pairedItem.item), [0, 1, 2]);
  assert.match(out[1].json.error, /^domain_not_found/);
  assert.equal(out[2].json.domain, 'nile-studio.net');
});

test('renew, transfer in, and the orders they leave', async () => {
  const api = create();
  const before = api.db.domains[0].expires_at;
  const [renewed] = await run(context({ resource: 'domain', operation: 'renew', domain: 'cedar-books.com', years: 2 }, { api }));
  assert.equal(Number(renewed.expires_at.slice(0, 4)), Number(before.slice(0, 4)) + 2);
  const [moved] = await run(context({ resource: 'domain', operation: 'transfer', newDomain: 'old-name.org', transferCode: 'abc', ...owner }, { api }));
  assert.deepEqual([moved.action, moved.expires_at], ['transfer', null]);
  const orders = await run(context({ resource: 'order', operation: 'getAll', returnAll: true }, { api }));
  assert.deepEqual(orders.map((o) => o.action), ['transfer', 'renew']);
  assert.equal(Object.keys(orders[0]).length, 10);
  const [one] = await run(context({ resource: 'order', operation: 'get', order: String(orders[1].id), simplify: false }, { api }));
  assert.equal(one.action, 'renew');
  assert.equal((await run(context({ resource: 'order', operation: 'getAll', returnAll: true, filters: { domain: 'old-name.org' } }, { api }))).length, 1);
});

test('get many: every page with Return All, and no more than the limit without it', async () => {
  const api = create();
  for (let i = 0; i < 230; i++) api.db.domains.push({ domain: `d${i}.com`, status: 'gone', expires_at: null });
  assert.equal((await run(context({ resource: 'domain', operation: 'getAll', returnAll: true }, { api }))).length, 233);
  const ctx = context({ resource: 'domain', operation: 'getAll', limit: 20, filters: { status: 'gone' } }, { api });
  assert.equal((await run(ctx)).length, 20);
  assert.deepEqual([ctx.sent.length, ctx.sent[0].qs.per_page, ctx.sent[0].qs.status], [1, 20, 'gone']);
});

test('the changes of one domain', async () => {
  const api = create();
  const of = async (operation, more = {}) => (await run(context({ resource: 'domain', operation, domain: 'cedar-books.com', ...more }, { api })))[0];
  assert.deepEqual((await of('updateNameservers', { nameservers: ['ns1.new.com', 'ns2.new.com'] })).nameservers, ['ns1.new.com', 'ns2.new.com']);
  assert.equal((await of('updatePrivacy', { privacy: false })).privacy, false);
  assert.equal((await of('getTransferCode')).auth_code, 'demo-Code-1');
  assert.equal((await of('get')).locked, false);
  assert.equal((await of('lock')).locked, true);
  await of('updateOwner', owner);
  assert.deepEqual([(await of('getOwner')).name, (await of('getOwner')).country], ['Omar Said', 'EG']);
});

test('DNS records: list, add with a priority only for MX, delete', async () => {
  const api = create();
  const of = (operation, more = {}) => run(context({ resource: 'dnsRecord', operation, domain: 'nile-studio.net', ...more }, { api }));
  const [added] = await of('create', { type: 'TXT', host: '_acme-challenge', value: 'proof', priority: 10 });
  assert.deepEqual([added.domain, added.type, added.host, added.priority], ['nile-studio.net', 'TXT', '_acme-challenge', undefined]);
  assert.equal((await of('create', { type: 'MX', host: '@', value: 'mx2.nile-studio.net', priority: 20 }))[0].priority, 20);
  assert.equal((await of('getAll')).length, 4);
  assert.deepEqual(await of('delete', { record: added.id }), [{ deleted: true }]);
  assert.equal((await of('getAll')).length, 3);
  await assert.rejects(run(context({ resource: 'dnsRecord', operation: 'getAll', domain: 'cedar-books.com' }, { api })), (e) => /ns1\.example\.com/.test(e.description));
});

test('prices and account', async () => {
  const rows = await run(context({ resource: 'price', operation: 'getAll', returnAll: true, filters: { tld: '.com, NET' } }));
  assert.deepEqual(rows.map((r) => [r.tld, r.register, r.currency]), [['com', '13.37', 'USD'], ['net', '14.90', 'USD']]);
  assert.equal((await run(context({ resource: 'account', operation: 'get' })))[0].balance, '250.00');
});

test('the lists of the pickers', async () => {
  const api = create();
  const pick = (method, params, ...args) => node.methods.listSearch[method].call(context(params, { api }), ...args);
  assert.deepEqual((await pick('searchDomains', {}, 'NILE')).results, [{ name: 'nile-studio.net', value: 'nile-studio.net' }]);
  assert.equal((await pick('searchRecords', { domain: 'nile-studio.net' })).results[0].name, 'A @ → 203.0.113.7');
  assert.deepEqual((await pick('searchRecords', { domain: '' })).results, []);
  await run(context({ resource: 'domain', operation: 'renew', domain: 'cedar-books.com', years: 1 }, { api }));
  assert.equal((await pick('searchOrders', {})).results[0].name.replace(/\d+/, 'N'), '#N cedar-books.com (renew, done)');
});

test('trigger: a domain near its date is told about once, and again only for its next date', async () => {
  const api = create();
  const memory = {};
  const poll = async () => ((await trigger.poll.call(pollContext({ event: 'domainExpiring', days: 30 }, { api, memory }))) ?? [[]])[0].map((x) => x.json);
  const first = await poll();
  assert.deepEqual(first.map((d) => [d.domain, d.days_left]), [['cedar-books.com', 12]]);
  assert.deepEqual(await poll(), []);
  const near = api.db.domains[0].expires_at;
  api.db.domains[0].expires_at = '2099-01-01';
  assert.deepEqual(await poll(), []);
  api.db.domains[0].expires_at = near;
  assert.equal((await poll()).length, 1);
});

test('trigger: a test shows the domain that expires first, however far that is, and remembers nothing', async () => {
  const api = create();
  const memory = {};
  const [items] = await trigger.poll.call(pollContext({ event: 'domainExpiring', days: 1 }, { api, memory, mode: 'manual' }));
  assert.deepEqual(items.map((x) => [x.json.domain, x.json.days_left]), [['cedar-books.com', 12]]);
  assert.deepEqual(memory, {});
});

test('trigger: a changed status with the one before it, nothing on the first look', async () => {
  const api = create();
  const memory = {};
  const poll = async () => ((await trigger.poll.call(pollContext({ event: 'domainStatusChanged' }, { api, memory }))) ?? [[]])[0].map((x) => x.json);
  assert.deepEqual(await poll(), []);
  api.db.domains[1].status = 'expired';
  api.db.domains.push({ domain: 'new.com', status: 'registering' });
  assert.deepEqual((await poll()).map((d) => [d.domain, d.previous_status, d.status]), [['nile-studio.net', 'active', 'expired'], ['new.com', null, 'registering']]);
  assert.deepEqual(await poll(), []);
});

test('trigger: a low balance once, and again after it has been above the amount; a test shows it either way', async () => {
  const api = create();
  const memory = {};
  const poll = async (mode) => ((await trigger.poll.call(pollContext({ event: 'balanceLow', amount: 50 }, { api, memory, mode }))) ?? [[]])[0].length;
  assert.equal(await poll(), 0);
  assert.equal(await poll('manual'), 1);
  api.db.balance = 20;
  assert.deepEqual([await poll(), await poll()], [1, 0]);
  api.db.balance = 90;
  assert.equal(await poll(), 0);
  api.db.balance = 10;
  assert.equal(await poll(), 1);
});

test('the package holds what it names, and every picker has its list', () => {
  for (const file of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) assert.ok(existsSync(join(__dirname, '..', file)), file);
  for (const name of ['arabyhost.svg', 'arabyhost.dark.svg']) assert.ok(existsSync(join(__dirname, '../dist/icons', name)), name);
  assert.equal(pkg.dependencies, undefined);
  for (const p of node.description.properties.filter((x) => x.type === 'resourceLocator')) {
    for (const mode of p.modes.filter((m) => m.type === 'list')) assert.ok(node.methods.listSearch[mode.typeOptions.searchListMethod], p.name);
  }
});

test('what is optional sits in a collection, and each text field shows an example', () => {
  const free = (p) => ['resource', 'operation', 'event', 'simplify', 'returnAll', 'limit'].includes(p.name) || p.type === 'collection';
  for (const { description } of [node, trigger]) {
    for (const p of description.properties) {
      assert.ok(p.required || free(p), `${description.displayName}: ${p.displayName} is optional and stands on its own`);
      assert.ok(p.type !== 'notice', p.displayName);
      for (const f of p.type === 'collection' ? p.options : [p]) {
        if (f.type === 'string' && !f.typeOptions?.password) assert.match(f.placeholder ?? '', /^e\.g\. /, f.displayName);
      }
    }
    for (const op of description.properties.filter((p) => p.name === 'operation')) {
      for (const o of op.options) assert.ok(o.description && o.action && !/ an? /.test(` ${o.action}`), o.name);
    }
  }
});

test('every operation on the list does something', async () => {
  const params = { ...owner, domains: 'a.com', newDomain: 'x.com', transferCode: 'c', nameservers: ['a.b', 'c.d'], privacy: true, type: 'A', host: '@', value: '203.0.113.9' };
  for (const p of node.description.properties.filter((x) => x.name === 'operation')) {
    for (const { value } of p.options) {
      const resource = p.displayOptions.show.resource[0];
      const api = create();
      await run(context({ resource: 'domain', operation: 'renew', domain: 'cedar-books.com' }, { api }));
      const rows = await run(context({ ...params, resource, operation: value, domain: 'nile-studio.net', record: 'a1', order: '381' }, { api }));
      assert.ok(rows.length > 0, `${resource}: ${value}`);
    }
  }
});
