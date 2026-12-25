import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';
import DomainReseller from '@arabyhost/domain-reseller';
import { ArabyHostDomainToolkit, domainTools } from '../index.js';

const OWNER = { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' };
// The public test key answers from sample data: nothing is bought and nothing is charged.
const client = new DomainReseller('ahdp_test');

const kit = options => {
  const tools = Object.fromEntries(new ArabyHostDomainToolkit(options).getTools().map(t => [t.name, t]));
  return { tools, run: async (name, args) => JSON.parse(await tools[name].invoke(args)) };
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
  assert.deepEqual(domainTools().map(t => t.name), ['domain_expiry', 'dns_lookup']);
});

test('a key alone reads; every right is given by name', () => {
  assert.deepEqual(Object.keys(kit({ client }).tools), ['domain_expiry', 'dns_lookup', 'check_domains', 'my_domains', 'dns_records']);
  assert.deepEqual(Object.keys(kit({ client, allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 20 }).tools).slice(5), ['add_dns_record', 'remove_dns_record', 'register_domain', 'renew_domain']);
});

test('does not start with half a permission', () => {
  assert.throws(() => new ArabyHostDomainToolkit({ allow: ['dns'] }), /needs a key/);
  assert.throws(() => new ArabyHostDomainToolkit({ client, allow: ['buy'] }), /not one of/);
  assert.throws(() => new ArabyHostDomainToolkit({ client, allow: ['renew'] }), /maxPrice/);
  assert.throws(() => new ArabyHostDomainToolkit({ client, allow: ['register'], maxPrice: 20 }), /owner/);
});

test('every tool has a name, a description and a schema a model can read', () => {
  for (const t of Object.values(kit({ client, allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 20 }).tools)) {
    const { function: f } = convertToOpenAITool(t);
    assert.match(f.name, /^[a-z_]{3,64}$/);
    assert.ok(f.description.length > 30 && f.description.length < 400);
    assert.equal(f.parameters.type, 'object');
  }
});

test('buys once a day at most, under the owner given in code', async () => {
  const { calls, client } = recorder();
  const { run } = kit({ client, allow: ['register', 'renew'], owner: OWNER, maxPrice: 25 });
  const bought = await run('register_domain', { domain: 'https://Nile-Books.com/about' });
  assert.deepEqual(bought, { order: 1, domain: 'nile-books.com', action: 'register', status: 'done', charged: '10.00 USD', balance: '90.00', expires_at: '2027-12-25' });
  await run('register_domain', { domain: 'nile-books.com' });
  assert.equal(calls[0].requestId, calls[1].requestId);
  assert.match(calls[0].requestId, /^lc-[0-9a-f]{40}$/);
  assert.equal(calls[0].contact, OWNER);
  await run('renew_domain', { domain: 'nile-books.com', years: 2 });
  assert.notEqual(calls[2].requestId, calls[0].requestId);
});

test('a full name becomes the domain and the part before it', async () => {
  const asked = [];
  const { run } = kit({ client: { addDnsRecord: async (domain, record) => { asked.push([domain, record]); return {}; } }, allow: ['dns'] });
  await run('add_dns_record', { name: 'shop.example.net', type: 'A', value: '203.0.113.10' });
  await run('add_dns_record', { name: 'Example.net.', type: 'MX', value: 'mail.example.net', priority: 10 });
  await run('add_dns_record', { name: '_dmarc.mail.example.net', type: 'TXT', value: 'v=DMARC1; p=none' });
  assert.deepEqual(asked, [
    ['example.net', { type: 'A', value: '203.0.113.10', host: 'shop' }],
    ['example.net', { type: 'MX', value: 'mail.example.net', priority: 10, host: '@' }],
    ['example.net', { type: 'TXT', value: 'v=DMARC1; p=none', host: '_dmarc.mail' }],
  ]);
  assert.match((await run('add_dns_record', { name: 'shop', type: 'A', value: '203.0.113.10' })).error, /not a domain name/);
});

test('refuses above the limit, taken names and unsold extensions without an order', async () => {
  const { calls, client } = recorder();
  const { run } = kit({ client, allow: ['register', 'renew'], owner: OWNER, maxPrice: 25 });
  assert.equal((await run('register_domain', { domain: 'nile-books.com', years: 3 })).code, 'above_limit');
  assert.equal((await run('renew_domain', { domain: 'nile-books.com', years: 3 })).code, 'above_limit');
  assert.equal((await run('register_domain', { domain: 'taken-books.com' })).code, 'taken');
  assert.equal((await run('renew_domain', { domain: 'nile-books.xyz' })).code, 'tld_unsupported');
  assert.match((await run('register_domain', { domain: 'nile books' })).error, /not a domain name/);
  assert.match((await run('register_domain', { domain: 'shop.nile-books.com' })).error, /part of nile-books\.com/);
  assert.match((await run('renew_domain', { domain: 'shop.nile-books.com' })).error, /part of nile-books\.com/);
  assert.equal(calls.length, 0);
});

const live = { skip: !process.env.LIVE };

test('ArabyHost\'s test account answers (live)', live, async () => {
  const { run } = kit({ client: new DomainReseller(`ahdp_test_lc${Math.random().toString(36).slice(2, 12)}`), allow: ['dns', 'register', 'renew'], owner: OWNER, maxPrice: 50 });
  const [free, taken] = await run('check_domains', { domains: ['nile-books.com', 'taken-books.com'] });
  assert.equal(free.available, true);
  assert.match(free.register, /^\d+\.\d\d USD$/);
  assert.equal(taken.available, false);
  assert.ok((await run('my_domains', {})).domains.some(d => d.domain === 'example.net'));
  const { record } = await run('add_dns_record', { name: 'shop.example.net', type: 'A', value: '203.0.113.10' });
  assert.equal(record.host, 'shop');
  assert.ok((await run('dns_records', { domain: 'example.net' })).records.some(r => r.id === record.id));
  assert.equal((await run('remove_dns_record', { domain: 'example.net', id: record.id })).removed, record.id);
  const bought = await run('register_domain', { domain: 'nile-books.com' });
  assert.equal(bought.status, 'done');
  assert.equal((await run('register_domain', { domain: 'nile-books.com' })).error !== undefined || bought.order !== undefined, true);
  assert.equal((await run('renew_domain', { domain: 'example.com' })).status, 'done');
});

test('registries and DNS answer (live)', live, async () => {
  const { run } = kit();
  const expiry = await run('domain_expiry', { domain: 'www.iana.org' });
  assert.equal(expiry.domain, 'iana.org');
  assert.ok(expiry.days_left > 0);
  assert.match((await run('domain_expiry', { domain: 'example.eg' })).note, /does not publish/);
  assert.equal((await run('domain_expiry', { domain: 'nobody-has-this-name-4f7c1d.com' })).registered, false);
  assert.ok((await run('dns_lookup', { name: 'iana.org', type: 'NS' })).records.length > 1);
  assert.equal((await run('dns_lookup', { name: 'nobody-has-this-name-4f7c1d.com', type: 'A' })).exists, false);
});
