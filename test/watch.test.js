'use strict';

const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');
const { domainsIn, readable } = require('../domains.js');
const { Registry } = require('../registry.js');
const { Watch } = require('../watch.js');
const { fakeRegistry } = require('./registry.js');

let registry;
let sent;
let logged;
let rows;
let time;
let refuse;
const at = date => (time = Date.parse(`${date}T12:00:00Z`));

before(async () => (registry = await fakeRegistry()));
after(() => registry.close());
beforeEach(() => {
  for (const name of Object.keys(registry.domains)) delete registry.domains[name];
  registry.asked.length = 0;
  sent = [];
  logged = [];
  rows = new Map();
  refuse = false;
  at('2026-12-25');
});

const component = (name, domain) => ({ kind: 'Component', metadata: { name, annotations: { 'arabyhost.com/domain': domain } } });
const log = level => text => logged.push(`${level}: ${text}`);
const watch = (entities, more = {}) =>
  new Watch({
    annotation: 'arabyhost.com/domain',
    daysBefore: [30, 14, 7, 1],
    findEntities: async () => entities,
    registry: new Registry({ listUrl: registry.listUrl, pauseMs: 0 }),
    store: { all: async () => new Map(rows), save: async row => void rows.set(row.name, row), remove: async name => void rows.delete(name) },
    notify: {
      send: async message => {
        if (refuse) throw new Error('503');
        sent.push(message);
      },
    },
    logger: { info: log('info'), warn: log('warn'), error: log('error') },
    now: () => time,
    ...more,
  });
const titles = () => sent.map(m => `${m.payload.severity}: ${m.payload.title}`);

test('the owners hear of each step once, and nothing after the renewal', async () => {
  registry.domains['example.com'] = { expires: '2027-02-01T00:00:00Z' };
  const w = watch([component('shop', 'example.com')]);
  for (const date of ['2026-12-25', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-20', '2027-01-26', '2027-01-30', '2027-01-31']) {
    at(date);
    await w.run();
  }
  assert.deepEqual(titles(), [
    'normal: example.com expires in 29 days',
    'normal: example.com expires in 11 days',
    'high: example.com expires in 5 days',
    'critical: example.com expires tomorrow',
  ]);
  assert.deepEqual(sent[0], {
    recipients: { type: 'entity', entityRef: ['component:default/shop'] },
    payload: {
      title: 'example.com expires in 29 days',
      description: 'The last day is 1 February 2027. Renew it at Example Registrar, or its site and mail stop.',
      severity: 'normal',
      topic: 'domain-expiry',
      scope: 'domain-expiry:example.com',
      link: '/catalog/default/component/shop',
    },
  });

  registry.domains['example.com'].expires = '2028-02-01T00:00:00Z';
  await w.run();
  assert.equal(sent.length, 4);
  assert.equal(rows.get('example.com').told, '');
  at('2028-01-28');
  await w.run();
  assert.equal(titles().at(-1), 'high: example.com expires in 3 days');
});

test('a domain that ran out, that is on hold, and that was lost', async () => {
  registry.domains['example.com'] = { expires: '2026-12-20T00:00:00Z' };
  const w = watch([component('shop', 'example.com')]);
  await w.run();
  registry.domains['example.com'].state = ['Client Hold'];
  await w.run();
  await w.run();
  registry.domains['example.com'].state = ['redemption period'];
  await w.run();
  delete registry.domains['example.com'];
  await w.run();
  await w.run();
  assert.deepEqual(titles(), [
    'critical: example.com has expired',
    'critical: example.com is switched off by its registry or registrar',
    'critical: example.com was not renewed and is in its last weeks',
    'critical: example.com is not registered any more',
  ]);
});

test('a name under the domain is enough, also under co.uk, and one domain is told once', async () => {
  registry.domains['co.uk'] = {};
  registry.domains['example.co.uk'] = { expires: '2026-12-28T00:00:00Z' };
  await watch([component('shop', 'https://shop.example.co.uk/ www.example.co.uk')]).run();
  assert.deepEqual(titles(), ['high: example.co.uk expires in 2 days']);
  assert.deepEqual(registry.asked.slice(0, 2), ['co.uk', 'example.co.uk']);
});

test('two entities with one domain are told together', async () => {
  registry.domains['example.com'] = { expires: '2026-12-26T18:00:00Z' };
  await watch([component('shop', 'example.com'), component('api', 'example.com')]).run();
  assert.deepEqual(sent.map(m => m.recipients.entityRef), [['component:default/shop', 'component:default/api']]);
});

test('a message that could not go out is tried again at the next look', async () => {
  registry.domains['example.com'] = { expires: '2027-01-05T00:00:00Z' };
  const w = watch([component('shop', 'example.com')]);
  refuse = true;
  await w.run();
  assert.match(logged[0], /^error: Could not tell the owners of example\.com/);
  refuse = false;
  await w.run();
  assert.equal(sent.length, 1);
});

test('a registry that does not answer changes nothing', async () => {
  registry.domains['example.com'] = { expires: '2027-01-05T00:00:00Z' };
  const w = watch([component('shop', 'example.com')]);
  await w.run();
  const known = rows.get('example.com');
  registry.domains['example.com'] = { status: 503 };
  at('2027-01-04');
  await w.run();
  assert.equal(sent.length, 1);
  assert.deepEqual(rows.get('example.com'), known);
  await watch([component('shop', 'example.org')]).run();
  assert.match(logged.join('\n'), /warn: The registry of example\.org did not answer/);
});

test('what cannot be watched is said in the log, once', async () => {
  const w = watch([component('shop', 'example.eg not-a-name typo.invalidending missing.com')]);
  await w.run();
  await w.run();
  assert.equal(sent.length, 0);
  assert.equal(logged.filter(l => l.includes('does not publish expiry dates')).length, 1);
  assert.equal(logged.filter(l => l.includes('missing.com is not registered')).length, 1);
  assert.equal(logged.filter(l => l.includes('an ending that does not exist')).length, 1);
  assert.match(logged[0], /^warn: .* holds what is not a domain name: not-a-name$/);
});

test('a domain that left the catalog is forgotten', async () => {
  registry.domains['example.com'] = { expires: '2027-06-01T00:00:00Z' };
  await watch([component('shop', 'example.com')]).run();
  await watch([]).run();
  assert.equal(rows.size, 0);
});

test('names as people write them', () => {
  assert.deepEqual(domainsIn('https://Shop.Example.com:8443/cart, متجر.com\nexample.net.').names, ['shop.example.com', 'xn--pgbep1f.com', 'example.net']);
  assert.deepEqual(domainsIn('192.0.2.1 localhost -a.com').wrong, ['192.0.2.1', 'localhost', '-a.com']);
  assert.deepEqual(domainsIn(undefined), { names: [], wrong: [] });
  assert.equal(readable('xn--pgbep1f.com'), 'متجر.com');
});
