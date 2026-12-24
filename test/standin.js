'use strict';

// A small copy of ArabyHost's domain API that keeps everything in memory. The tests and the demo run against it, so
// nothing is bought and no key is needed. Same addresses, answers and refusals as the real one; key: ahdp_demo.
const PRICES = { com: '13.37', net: '14.90', org: '12.80', store: '5.99', dev: '15.20' };
const TAKEN = ['example.com', 'example.net', 'google.com'];
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

class Refusal extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    Object.assign(this, { status, error: { code, message, ...extra } });
  }
}

function create() {
  const name = (domain, expires_at, status = 'active') => ({
    domain, status, expires_at, registered_at: '2025-01-10T09:00:00+00:00',
    nameservers: ['ns1.example.com', 'ns2.example.com'], dns: null, locked: true, privacy: true,
  });
  const db = {
    balance: 250, orders: [], calls: [],
    domains: [name('cedar-books.com', day(12)), name('nile-studio.net', day(140)), name('sinai-coffee.store', day(71))],
    records: {
      'nile-studio.net': [
        { id: 'a1', type: 'A', host: '@', value: '203.0.113.7' },
        { id: 'a2', type: 'MX', host: '@', value: 'mail.nile-studio.net', priority: 10 },
      ],
    },
    owners: {},
  };
  db.domains[1].nameservers = [];
  const extension = (domain) => domain.slice(domain.indexOf('.') + 1);
  const price = (domain) => {
    const p = PRICES[extension(domain)];
    if (!p) throw new Refusal(422, 'tld_unsupported', 'This extension is not offered.');
    return p;
  };
  const own = (domain) => {
    const found = db.domains.find((d) => d.domain === domain);
    if (!found) throw new Refusal(404, 'domain_not_found', 'You have no name like this.');
    return found;
  };
  const contact = (c) => {
    const wrong = {};
    for (const f of ['name', 'email', 'phone_cc', 'phone', 'address', 'city', 'zip', 'country']) {
      if (!c || !c[f]) wrong[`contact.${f}`] = [`The contact.${f} field is required.`];
    }
    if (Object.keys(wrong).length) throw new Refusal(422, 'invalid_request', 'Some fields are missing or wrong.', { fields: wrong });
    return c;
  };
  const buy = (action, domain, body, done) => {
    const before = body.request_id && db.orders.find((o) => o.request_id === body.request_id);
    if (before && (before.domain !== domain || before.action !== action)) {
      throw new Refusal(409, 'request_id_reused', 'This request_id belongs to another purchase.');
    }
    if (!before) {
      const years = body.years || 1;
      const cost = Number(price(domain)) * years;
      if (cost > db.balance) {
        throw new Refusal(402, 'insufficient_balance', 'Your balance is too low for this order.', {
          price: cost.toFixed(2), balance: db.balance.toFixed(2), currency: 'USD',
        });
      }
      done(years);
      db.balance -= cost;
      db.orders.unshift({
        id: 381 + db.orders.length, action, domain, years, status: 'done', request_id: body.request_id ?? null, currency: 'USD',
        charged: cost.toFixed(2), paid: cost.toFixed(2), settled: false, error: null, created_at: new Date().toISOString(),
      });
    }
    return { order: before || db.orders[0], domain: own(domain), balance: db.balance.toFixed(2), warnings: [] };
  };
  const paged = (rows, q) => {
    const per_page = Number(q.per_page || 50);
    const page = Number(q.page || 1);
    return { data: rows.slice((page - 1) * per_page, page * per_page), meta: { page, per_page, total: rows.length, last_page: Math.max(1, Math.ceil(rows.length / per_page)) } };
  };

  /** One call: { method, path, query, body, key } in, { status, body } out. */
  function answer({ method, path, query = {}, body = {}, key }) {
    db.calls.push({ method, path, query, body });
    try {
      if (key !== 'ahdp_demo') throw new Refusal(401, 'invalid_key', 'The key is missing, wrong or revoked.');
      const [, first, second, third, fourth, fifth] = path.split('/').map(decodeURIComponent);
      const ok = (data, status = 200) => ({ status, body: { data } });
      if (first === 'account') {
        return ok({ name: 'Demo Company', currency: 'USD', balance: db.balance.toFixed(2), pricing: { markup_percent: 0, markup_fixed_per_year: '0.00', usd_rate: null }, daily_limit: null, spent_today: '0.00', defaults: { mode: 'nameservers', nameservers: ['ns1.example.com', 'ns2.example.com'] } });
      }
      if (first === 'prices') {
        const want = query.tld ? String(query.tld).split(',') : Object.keys(PRICES);
        return ok({ currency: 'USD', per: 'year', tlds: want.filter((t) => PRICES[t]).map((tld) => ({ tld, register: PRICES[tld], renew: PRICES[tld], transfer: PRICES[tld], min_years: 1, max_years: 10 })) });
      }
      if (first === 'orders') {
        if (!second) return { status: 200, body: paged(db.orders.filter((o) => !query.domain || o.domain === query.domain), query) };
        const order = db.orders.find((o) => String(o.id) === second);
        if (!order) throw new Refusal(404, 'order_not_found', 'You have no order with this number.');
        return ok(order);
      }
      if (first !== 'domains') throw new Refusal(404, 'not_found', 'No such address.');
      if (!second && method === 'GET') {
        return { status: 200, body: paged(db.domains.filter((d) => !query.status || d.status === query.status), query) };
      }
      if (second === 'check') {
        return ok(body.domains.map((domain) => {
          const p = PRICES[extension(domain)];
          const available = Boolean(p) && !TAKEN.includes(domain) && !db.domains.some((d) => d.domain === domain);
          const row = { domain, available, premium: false, reason: p ? (available ? null : 'not_available') : 'tld_unsupported' };
          return p ? { ...row, price: { register: p, renew: p, transfer: p, currency: 'USD' }, min_years: 1, max_years: 10 } : row;
        }));
      }
      if (!second && method === 'POST') {
        const c = contact(body.contact);
        const placed = buy('register', body.domain, body, (years) => {
          if (TAKEN.includes(body.domain) || db.domains.some((d) => d.domain === body.domain)) {
            throw new Refusal(409, 'not_available', 'This name is registered already.');
          }
          db.domains.push({ ...name(body.domain, day(365 * years)), registered_at: new Date().toISOString(), nameservers: body.nameservers || ['ns1.example.com', 'ns2.example.com'], privacy: body.privacy !== false });
          db.owners[body.domain] = c;
        });
        return ok(placed, 201);
      }
      if (second === 'transfer') {
        const c = contact(body.contact);
        const placed = buy('transfer', body.domain, body, () => {
          db.domains.push({ ...name(body.domain, null, 'transfer_pending'), registered_at: null });
          db.owners[body.domain] = c;
        });
        return ok(placed, 202);
      }
      const domain = own(second);
      const change = (values) => ok(Object.assign(domain, values));
      if (!third) return ok(domain);
      if (third === 'renew') {
        return ok(buy('renew', second, body, (years) => {
          const d = new Date(domain.expires_at);
          d.setUTCFullYear(d.getUTCFullYear() + years);
          domain.expires_at = d.toISOString().slice(0, 10);
        }));
      }
      if (third === 'nameservers') {
        if (body.nameservers.length < 2) throw new Refusal(422, 'invalid_dns', 'The nameservers or records are not valid.', { field: 'nameservers', reason: 'two_or_more' });
        delete db.records[second];
        return change({ nameservers: body.nameservers });
      }
      if (third === 'privacy') return change({ privacy: body.enabled });
      if (third === 'lock') return change({ locked: true });
      if (third === 'auth-code') {
        domain.locked = false;
        return ok({ domain: second, auth_code: 'demo-Code-1', locked: false });
      }
      if (third === 'contact') {
        if (method === 'PUT') {
          db.owners[second] = contact(body.contact);
          return ok(domain);
        }
        return ok({ domain: second, contact: db.owners[second] || { name: 'Mona Adel', email: 'mona@example.org', phone_cc: '+20', phone: '1001234567', address: '5 Garden St', city: 'Cairo', zip: '11511', country: 'EG' } });
      }
      if (third === 'dns') {
        const records = db.records[second];
        if (!fourth) return ok({ domain: second, active: Boolean(records), records: records || [], forward: null, nameservers: domain.nameservers });
        if (!records) throw new Refusal(409, 'dns_not_active', 'This name does not use our DNS records.', { nameservers: domain.nameservers });
        if (method === 'POST') {
          const record = { id: 'r' + (db.calls.length + 100), ...body };
          records.push(record);
          return ok({ domain: second, record }, 201);
        }
        const at = records.findIndex((r) => r.id === fifth);
        if (at < 0) throw new Refusal(404, 'record_not_found', 'The name has no record with this id.');
        records.splice(at, 1);
        return ok({ domain: second, removed: fifth });
      }
      throw new Refusal(404, 'not_found', 'No such address.');
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      return { status: e.status, body: { error: e.error } };
    }
  }
  return { db, answer };
}

module.exports = { create };
