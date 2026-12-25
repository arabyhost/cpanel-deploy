import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const R = createRequire(import.meta.url)('./domain-expiry@arabyhost/files/domain-expiry@arabyhost/rdap.js');

test('cleans what people paste', () => {
  assert.equal(R.cleanName(' https://www.Example.com/page?x=1 '), 'www.example.com');
  assert.equal(R.cleanName('info@example.org'), 'example.org');
  assert.equal(R.cleanName('*.example.net.'), 'example.net');
  assert.equal(R.cleanName('example.com:8080'), 'example.com');
  assert.equal(R.cleanName(undefined), '');
});

test('knows a domain name', () => {
  for (const name of ['example.com', 'a.co', 'shop.example.co.uk', 'xn--pgbep1f.com', 'example.xn--wgbh1c']) assert.ok(R.isName(name), name);
  for (const name of ['example', '-a.com', 'a..com', 'a b.com', 'example.1', '']) assert.ok(!R.isName(name), name);
});

test('reads the list of registries', () => {
  const servers = R.readServers({ services: [[['COM', 'net'], ['http://a.example/', 'https://b.example/v1']], [['old'], ['http://only.example/']], null] });
  assert.deepEqual(servers, { com: 'https://b.example/v1/', net: 'https://b.example/v1/' });
  assert.deepEqual(R.readServers(null), {});
});

test('asks for the registered name first', () => {
  assert.deepEqual(R.candidates('shop.example.co.uk'), ['co.uk', 'example.co.uk', 'shop.example.co.uk']);
  assert.deepEqual(R.candidates('example.com'), ['example.com']);
});

test('reads one answer', () => {
  const answer = { objectClassName: 'domain', events: [{ eventAction: 'expiration', eventDate: '2027-08-13T04:00:00Z' }], entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', ' Example Registrar ']]] }] };
  assert.deepEqual(R.readDomain(answer), { expires: Date.UTC(2027, 7, 13, 4), registrar: 'Example Registrar' });
  assert.deepEqual(R.readDomain({ objectClassName: 'domain' }), { expires: null, registrar: null });
  assert.equal(R.readDomain({ errorCode: 404 }), null);
});

test('reads a date typed by hand', () => {
  assert.equal(R.readDate('2027-02-28'), new Date(2027, 1, 28, 23, 59, 59).getTime());
  for (const text of ['2027-02-30', '28/02/2027', '', undefined]) assert.equal(R.readDate(text), null);
});

test('warns once at each step', () => {
  assert.equal(R.warningStep(31, 30), null);
  assert.equal(R.warningStep(30, 30), 30);
  assert.equal(R.warningStep(14, 30), 14);
  assert.equal(R.warningStep(3, 30), 7);
  assert.equal(R.warningStep(0, 30), 1);
  assert.equal(R.warningStep(-1, 30), -1);
  assert.equal(R.warningStep(6, 5), null);
  assert.equal(R.warningStep(5, 5), 5);
  assert.equal(R.warningStep(20, 60), 60);
});

test('the real registries', { skip: !process.env.LIVE }, async () => {
  const servers = R.readServers(await (await fetch(R.LIST_URL)).json());
  assert.ok(Object.keys(servers).length > 1000);
  const answer = await (await fetch(`${servers.com}domain/example.com`)).json();
  assert.ok(R.readDomain(answer).expires > Date.now());
});
