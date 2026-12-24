'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DomainReseller, DomainResellerError, VERSION } = require('../src/index.js');

const CONTACT = {
  name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567',
  address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG',
};

const ok = (data, more = {}) => new Response(JSON.stringify({ data, ...more }));
const failed = (status, code, more = {}) => new Response(JSON.stringify({ error: { code, message: 'Told in words.', ...more } }), { status });

function api(...answers) {
  const sent = [];
  const fetch = async (url, request) => {
    sent.push({ url, ...request });
    const answer = answers.shift();
    if (!answer) assert.fail(`One call too many: ${request.method} ${url}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { sent, reseller: new DomainReseller('ahdp_test', { fetch }) };
}

test('a name is checked with the key in the header only', async () => {
  const { sent, reseller } = api(ok([{ domain: 'example.com', available: true }]));

  assert.equal((await reseller.check('example.com')).available, true);
  assert.equal(sent[0].method, 'POST');
  assert.equal(sent[0].url, 'https://panel.arabyhost.com/api/partner/v1/domains/check');
  assert.equal(sent[0].body, '{"domains":["example.com"]}');
  assert.equal(sent[0].headers.Authorization, 'Bearer ahdp_test');
  assert.equal(sent[0].headers['Accept-Language'], 'en');
  assert.ok(sent[0].headers['User-Agent'].startsWith(`ArabyHost-Node/${VERSION} `));
});

test('a purchase carries its request id', async () => {
  const { sent, reseller } = api(ok({ order: { id: 7, status: 'done' } }));
  const placed = await reseller.register('example.com', { contact: CONTACT, requestId: 10452, years: 2 });

  assert.equal(placed.order.id, 7);
  assert.deepEqual(JSON.parse(sent[0].body), { request_id: '10452', domain: 'example.com', contact: CONTACT, years: 2 });
});

test('a purchase without a request id is never sent', async () => {
  const { sent, reseller } = api();

  await assert.rejects(reseller.renew('example.com', {}), TypeError);
  await assert.rejects(reseller.register('example.com', { contact: CONTACT, requestId: '  ' }), TypeError);
  assert.equal(sent.length, 0);
});

test('a purchase that got no answer is sent again with the same id', async () => {
  const { sent, reseller } = api(new Error('socket hang up'), ok({ order: { id: 9 } }));

  assert.equal((await reseller.renew('example.com', { requestId: 'invoice-1' })).order.id, 9);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body, sent[1].body);
});

test('no answer at all is an error with its own code', async () => {
  const { sent, reseller } = api(new Error('a'), new Error('b'), new Error('c'));

  await assert.rejects(reseller.account(), (e) => e instanceof DomainResellerError && e.code === 'no_answer' && e.cause.message === 'c');
  assert.equal(sent.length, 3);
});

test('an error keeps its code, status and details, and is not sent again', async () => {
  const { sent, reseller } = api(failed(402, 'insufficient_balance', { price: '13.37', balance: '2.00' }));

  await assert.rejects(reseller.renew('example.com', { requestId: 'invoice-2' }), (e) => {
    assert.equal(e.code, 'insufficient_balance');
    assert.equal(e.status, 402);
    assert.equal(e.details.price, '13.37');
    return true;
  });
  assert.equal(sent.length, 1);
});

test('an answer that is not JSON is an error too', async () => {
  const { reseller } = api(new Response('<html>', { status: 502 }));

  await assert.rejects(reseller.account(), { code: 'http_502', status: 502 });
});

test('every name is read, page after page', async () => {
  const { sent, reseller } = api(ok([{ domain: 'a.com' }, { domain: 'b.com' }], { meta: { last_page: 2 } }), ok([{ domain: 'c.com' }], { meta: { last_page: 2 } }));
  const names = [];
  for await (const name of reseller.eachDomain({ status: 'active' })) names.push(name.domain);

  assert.deepEqual(names, ['a.com', 'b.com', 'c.com']);
  assert.ok(sent[1].url.endsWith('/domains?per_page=100&status=active&page=2'));
});

test('one record is added and removed without touching the others', async () => {
  const record = { type: 'TXT', host: '@', value: 'v=spf1 -all' };
  const { sent, reseller } = api(ok({ domain: 'example.com', record: { id: 'r/1', ...record } }), ok({ domain: 'example.com', removed: 'r/1' }));
  const added = await reseller.addDnsRecord('example.com', record);
  await reseller.removeDnsRecord('example.com', added.record.id);

  assert.equal(sent[0].url, 'https://panel.arabyhost.com/api/partner/v1/domains/example.com/dns/records');
  assert.equal(sent[1].method, 'DELETE');
  assert.ok(sent[1].url.endsWith('/dns/records/r%2F1'));
  assert.equal(sent[1].body, undefined);
});

test('a wrong key is refused before any call', () => {
  assert.throws(() => new DomainReseller('sk_live'), /ahdp_/);
});

test('the module can be imported too', async () => {
  const module = await import('../src/index.mjs');
  assert.equal(module.default, DomainReseller);
  assert.equal(module.DomainResellerError, DomainResellerError);
});
