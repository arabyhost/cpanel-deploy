import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';

const page = readFileSync('app/panel.html', 'utf8').match(/<main[\s\S]*<\/main>/)[0];
const $ = (id) => document.getElementById(id);
const settle = async () => { for (let i = 0; i < 40; i++) { await Promise.resolve(); } };

const day = (n) => new Date(Date.now() + n * 86400000 + 3600000).toISOString();
const card = (ends, status = []) => ({
  status, events: [{ eventAction: 'registration', eventDate: '2014-03-09T10:00:00Z' }, { eventAction: 'expiration', eventDate: day(ends) }],
  nameservers: [{ ldhName: 'NS1.EXAMPLE-DNS.NET' }],
  entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar Ltd']]] }]
});
const REGISTRY = { 'example.com': () => card(212), 'example.net': () => card(11), 'example.org': () => card(-6), 'on-hold-example.com': () => card(300, ['client hold']), 'gone-example.com': () => card(-40, ['redemption period']) };
const good = { A: ['192.0.2.10'], MX: ['10 aspmx.l.google.com.'], TXT: ['v=spf1 include:_spf.google.com ~all'], NS: ['ns1.example-dns.net.'], D: ['v=DMARC1; p=reject'] };
const ZONES = { 'example.com': good, 'example.net': { ...good, MX: ['0 mail.example.net.'], TXT: ['v=spf1 a ~all', 'v=spf1 mx ~all'], D: [] }, 'example.org': { ...good, MX: ['0 .'], A: [] }, 'no-registry-example.eg': { ...good, TXT: [] } };
let asked, desk, activate, down;

// the registries and the DNS, as their public services answer
function answer(address) {
  asked.push(address);
  const url = new URL(address), reply = (status, body) => Promise.resolve({ status, ok: status < 300, json: () => Promise.resolve(body) });
  if (url.hostname === 'dns.google') {
    const type = url.searchParams.get('type'), dmarc = url.searchParams.get('name').startsWith('_dmarc.'), zone = ZONES[url.searchParams.get('name').replace('_dmarc.', '')];
    return reply(200, zone ? { Status: 0, Answer: zone[dmarc ? 'D' : type].map((data) => ({ type: { A: 1, NS: 2, MX: 15, TXT: 16 }[type], data })) } : { Status: 3 });
  }
  const found = REGISTRY[url.pathname.split('/domain/')[1]];
  return down ? reply(503) : found ? reply(200, found()) : reply(404);
}

async function open({ email = 'mona@mail.example.com', locale = 'en' } = {}) {
  vi.resetModules();
  document.body.innerHTML = page;
  asked = []; down = false;
  desk = { ticket: { id: 104 }, requester: { email }, loggedInUser: { contact: { language: locale } } };
  window.app = { initialized: () => Promise.resolve({
    events: { on: (name, then) => { activate = then; } },
    data: { get: (name) => desk[name] ? Promise.resolve({ [name]: desk[name] }) : Promise.reject(new Error('not here')) }
  }) };
  vi.stubGlobal('fetch', vi.fn(answer));
  await import('../app/strings.js');
  await import('../app/registries.js');
  await import('../app/facts.js');
  await import('../app/desk.js');
  await import('../app/panel.js');
  await settle();
}
const ask = async (name) => { $('domain').value = name; $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle(); };
const seen = () => $('app').textContent.replace(/[\u2066\u2069]/g, '');

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('takes the domain out of the requester\'s address', async () => {
  await open();
  expect($('domain').value).toBe('example.com');
  expect(seen()).toContain('212 days left');
  expect(seen()).toContain('Google Workspace');
  expect($('warnings').children).toHaveLength(0);
  expect(asked.every((a) => !a.includes('mona'))).toBe(true);
});

test('warns about a renewal that is near and about double SPF', async () => {
  await open();
  await ask('https://www.example.net/contact?x=1');
  expect($('ends').className).toBe('ends soon');
  expect(seen()).toContain('More than one SPF record');
});

test('warns about domains that ended, are on hold or about to be deleted', async () => {
  await open();
  await ask('example.org');
  expect(seen()).toContain('The domain has expired');
  await ask('on-hold-example.com');
  expect(seen()).toContain('switched the domain off');
  await ask('gone-example.com');
  expect(seen()).toContain('about to be deleted');
});

test('says what it cannot know', async () => {
  await open();
  await ask('no-registry-example.eg');
  expect(seen()).toContain('.eg registry has no public lookup');
  await ask('free-example.com');
  expect(seen()).toContain('is not registered');
  await ask('hello world');
  expect($('note').className).toBe('note bad');
});

test('shows the records when the registry is down', async () => {
  await open();
  down = true;
  $('domain').value = 'example.com';
  $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.advanceTimersByTimeAsync(2000);
  await settle();
  expect(seen()).toContain('gave no answer');
});

test('does not look up a shared mail service', async () => {
  await open({ email: 'mona@gmail.com', locale: 'ar' });
  expect(asked).toHaveLength(0);
  expect(document.documentElement.dir).toBe('rtl');
  expect($('note').hidden).toBe(false);
});

test('copies the facts as text', async () => {
  await open();
  let kept = '';
  document.execCommand = () => { kept = document.querySelector('textarea').value; return true; };
  $('copy').click();
  expect(kept).toContain('Registrar: Example Registrar Ltd');
  document.execCommand = () => { throw new Error('not allowed'); };
  $('copy').click();
  expect($('copy').textContent).toBe('The browser did not allow copying');
});

test('starts again at the next ticket', async () => {
  await open();
  const before = asked.length;
  activate();
  await settle();
  expect(asked).toHaveLength(before);
  desk.ticket = { id: 105 };
  desk.requester = { email: 'sami@example.net' };
  activate();
  await settle();
  expect($('domain').value).toBe('example.net');
  desk.ticket = { id: 106 };
  desk.requester = null;
  activate();
  await settle();
  expect($('facts').hidden).toBe(true);
  expect($('domain').value).toBe('');
});
