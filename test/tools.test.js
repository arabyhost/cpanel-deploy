import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asSchema, streamText } from 'ai';
import * as mocks from 'ai/test';
import DomainReseller from '@arabyhost/domain-reseller';
import { arabyHostTools, domainTools } from '../index.js';

const OWNER = { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' };
// The public test key answers from sample data: nothing is bought and nothing is charged.
const client = new DomainReseller('ahdp_test');

const kit = options => {
  const tools = arabyHostTools(options);
  return { tools, run: (name, args) => tools[name].execute(args, { toolCallId: 'call_1', messages: [] }) };
};

/** A client that writes down what it was asked. */
function recorder({ price = '10.00' } = {}) {
  const calls = [];
  const order = (action, domain, o) => { calls.push({ action, domain, ...o }); return { order: { id: 1, action, domain, status: 'done', currency: 'USD', charged: price }, domain: { expires_at: '2027-12-25' }, balance: '90.00' }; };
  return {
    calls,
    client: {
      check: async domain => (domain.startsWith('taken') ? { domain, available: false, reason: 'taken' } : { domain, available: true, price: { register: price, renew: price, currency: 'USD' } }),
      prices: async tlds => ({ currency: 'USD', tlds: tlds.filter(t => t === 'com').map(tld => ({ tld, register: price, renew: price })) }),
      register: async (domain, o) => order('register', domain, o),
      renew: async (domain, o) => order('renew', domain, o),
    },
  };
}

test('without a key: expiry dates and DNS only', () => {
  assert.deepEqual(Object.keys(domainTools()), ['domainExpiry', 'dnsLookup']);
});

test('a key alone reads; every right is given by name', () => {
  assert.deepEqual(Object.keys(kit({ client }).tools), ['domainExpiry', 'dnsLookup', 'checkDomains', 'myDomains', 'dnsRecords']);
  assert.deepEqual(Object.keys(kit({ client, allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 20 }).tools).slice(5), ['addDnsRecord', 'removeDnsRecord', 'registerDomain', 'renewDomain']);
});

test('does not start with half a permission', () => {
  assert.throws(() => arabyHostTools({ allow: ['dns'] }), /needs a key/);
  assert.throws(() => arabyHostTools({ client, allow: ['buy'] }), /not one of/);
  assert.throws(() => arabyHostTools({ client, allow: ['renew'] }), /maxPrice/);
  assert.throws(() => arabyHostTools({ client, allow: ['register'], maxPrice: 20 }), /owner/);
});

test('every tool has a description and a schema a model can read', async () => {
  for (const t of Object.values(kit({ client, allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 20 }).tools)) {
    assert.ok(t.description.length > 30 && t.description.length < 400);
    assert.equal((await asSchema(t.inputSchema).jsonSchema).type, 'object');
  }
});

test('buys once a day at most, under the owner given in code', async () => {
  const { calls, client } = recorder();
  const { run } = kit({ client, allow: ['register', 'renew'], owner: OWNER, maxPrice: 25 });
  const bought = await run('registerDomain', { domain: 'https://Nile-Books.com/about' });
  assert.deepEqual(bought, { order: 1, domain: 'nile-books.com', action: 'register', status: 'done', charged: '10.00 USD', balance: '90.00', expires_at: '2027-12-25' });
  await run('registerDomain', { domain: 'nile-books.com' });
  assert.equal(calls[0].requestId, calls[1].requestId);
  assert.match(calls[0].requestId, /^ai-[0-9a-f]{40}$/);
  assert.equal(calls[0].contact, OWNER);
  await run('renewDomain', { domain: 'nile-books.com', years: 2 });
  assert.notEqual(calls[2].requestId, calls[0].requestId);
});

test('a full name becomes the domain and the part before it', async () => {
  const asked = [];
  const { run } = kit({ client: { addDnsRecord: async (domain, record) => { asked.push([domain, record]); return {}; } }, allow: ['dns'] });
  await run('addDnsRecord', { name: 'shop.example.net', type: 'A', value: '203.0.113.10' });
  await run('addDnsRecord', { name: 'Example.net.', type: 'MX', value: 'mail.example.net', priority: 10 });
  await run('addDnsRecord', { name: '_dmarc.mail.example.net', type: 'TXT', value: 'v=DMARC1; p=none' });
  assert.deepEqual(asked, [
    ['example.net', { type: 'A', value: '203.0.113.10', host: 'shop' }],
    ['example.net', { type: 'MX', value: 'mail.example.net', priority: 10, host: '@' }],
    ['example.net', { type: 'TXT', value: 'v=DMARC1; p=none', host: '_dmarc.mail' }],
  ]);
  assert.match((await run('addDnsRecord', { name: 'shop', type: 'A', value: '203.0.113.10' })).error, /not a domain name/);
});

test('refuses above the limit, taken names and unsold extensions without an order', async () => {
  const { calls, client } = recorder();
  const { run } = kit({ client, allow: ['register', 'renew'], owner: OWNER, maxPrice: 25 });
  assert.equal((await run('registerDomain', { domain: 'nile-books.com', years: 3 })).code, 'above_limit');
  assert.equal((await run('renewDomain', { domain: 'nile-books.com', years: 3 })).code, 'above_limit');
  assert.equal((await run('registerDomain', { domain: 'taken-books.com' })).code, 'taken');
  assert.equal((await run('renewDomain', { domain: 'nile-books.xyz' })).code, 'tld_unsupported');
  assert.match((await run('registerDomain', { domain: 'nile books' })).error, /not a domain name/);
  assert.match((await run('registerDomain', { domain: 'shop.nile-books.com' })).error, /part of nile-books\.com/);
  assert.match((await run('renewDomain', { domain: 'shop.nile-books.com' })).error, /part of nile-books\.com/);
  assert.equal(calls.length, 0);
});

test('streamText runs a tool too', async () => {
  const Model = mocks.MockLanguageModelV4 ?? mocks.MockLanguageModelV3 ?? mocks.MockLanguageModelV2;
  const old = Model === mocks.MockLanguageModelV2;
  const parts = [
    { type: 'stream-start', warnings: [] },
    { type: 'tool-call', toolCallId: 'call_7', toolName: 'checkDomains', input: JSON.stringify({ domains: ['nile-books.com'] }) },
    old
      ? { type: 'finish', finishReason: 'tool-calls', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } }
      : { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } } },
  ];
  const model = new Model({ doStream: async () => ({ stream: new ReadableStream({ start(c) { parts.forEach(p => c.enqueue(p)); c.close(); } }) }) });
  const result = streamText({ model, tools: kit({ client: { checkMany: async names => names.map(domain => ({ domain, available: true })) } }).tools, prompt: 'Go' });
  await result.consumeStream();
  const [answer] = await result.toolResults;
  assert.equal(answer.output.domains[0].available, true);
});

const live = { skip: !process.env.LIVE };

test('ArabyHost\'s test account answers (live)', live, async () => {
  const { run } = kit({ client: new DomainReseller(`ahdp_test_ai${Math.random().toString(36).slice(2, 12)}`), allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 50 });
  const [free, taken] = (await run('checkDomains', { domains: ['nile-books.com', 'taken-books.com'] })).domains;
  assert.equal(free.available, true);
  assert.match(free.register, /^\d+\.\d\d USD$/);
  assert.equal(taken.available, false);
  assert.ok((await run('myDomains', {})).domains.some(d => d.domain === 'example.net'));
  const { record } = await run('addDnsRecord', { name: 'shop.example.net', type: 'A', value: '203.0.113.10' });
  assert.equal(record.host, 'shop');
  assert.ok((await run('dnsRecords', { domain: 'example.net' })).records.some(r => r.id === record.id));
  assert.equal((await run('removeDnsRecord', { domain: 'example.net', id: record.id })).removed, record.id);
  const bought = await run('registerDomain', { domain: 'nile-books.com' });
  assert.equal(bought.status, 'done');
  assert.equal((await run('registerDomain', { domain: 'nile-books.com' })).error !== undefined || bought.order !== undefined, true);
  assert.equal((await run('renewDomain', { domain: 'example.com' })).status, 'done');
});

test('registries and DNS answer (live)', live, async () => {
  const { run } = kit();
  const expiry = await run('domainExpiry', { domain: 'www.iana.org' });
  assert.equal(expiry.domain, 'iana.org');
  assert.ok(expiry.days_left > 0);
  assert.match((await run('domainExpiry', { domain: 'example.eg' })).note, /does not publish/);
  assert.equal((await run('domainExpiry', { domain: 'nobody-has-this-name-4f7c1d.com' })).registered, false);
  assert.ok((await run('dnsLookup', { name: 'iana.org', type: 'NS' })).records.length > 1);
  assert.equal((await run('dnsLookup', { name: 'nobody-has-this-name-4f7c1d.com', type: 'A' })).exists, false);
});
