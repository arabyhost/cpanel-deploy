import { createHash } from 'node:crypto';
import { tool } from 'ai';
import { z } from 'zod';
import DomainReseller from '@arabyhost/domain-reseller';
import { Registry, dnsLookup, RECORD_TYPES } from './registry.js';

const WRITES = ['dns', 'register', 'renew'];
const ENDING = 'A domain name in Latin letters, such as example.com. Not a web address.';

/** shop.Example.com. or https://example.com/page → example.com-like name, or an error the model can read. */
function cleanName(value) {
  const name = String(value ?? '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#:].*$/, '').replace(/\.$/, '');
  if (!/^(?=.{4,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z0-9-]{2,63}$/.test(name)) {
    throw new Error(`"${String(value).slice(0, 80)}" is not a domain name. Write it like example.com.`);
  }
  return name;
}

/** shop.example.com → ['example.com', 'shop']. Every extension sold has one part, so the domain is the last two. */
function split(value) {
  const labels = cleanName(value).split('.');
  return [labels.slice(-2).join('.'), labels.slice(0, -2).join('.') || '@'];
}

/** A purchase is for the name itself: shop.example.com never becomes an order for example.com. */
function whole(value) {
  const [domain, host] = split(value);
  if (host !== '@' && host !== 'www') throw new Error(`"${host}.${domain}" is a part of ${domain}. Only ${domain} itself can be bought or renewed.`);
  return domain;
}

/** The model reads what a tool returns, so a refusal goes back to it as an answer instead of ending the run. */
const make = (description, inputSchema, run) => tool({
  description,
  inputSchema,
  execute: async input => {
    try {
      return await run(input ?? {});
    } catch (error) {
      return { error: error?.message || 'The tool did not get an answer.', ...(error?.code ? { code: error.code } : {}) };
    }
  },
});

const money = (price, currency) => `${price} ${currency}`;

const domain = z.string().describe(ENDING);
const years = z.number().int().min(1).max(10).optional().describe('Default 1');

/** Domain tools for the AI SDK. Without a key: expiry dates and DNS. With an ArabyHost key: prices, your names, DNS changes and purchases. */
export function arabyHostTools({ key, allow = [], owner, maxPrice, client, registry = new Registry() } = {}) {
  for (const right of allow) if (!WRITES.includes(right)) throw new TypeError(`allow: "${right}" is not one of ${WRITES.join(', ')}.`);
  const api = client ?? (key ? new DomainReseller(key) : null);
  if (allow.length && !api) throw new TypeError('allow needs a key.');
  const buys = allow.includes('register') || allow.includes('renew');
  const most = Number(maxPrice);
  if (buys && !(most > 0)) throw new TypeError('allow: register and renew need maxPrice, the most one order may cost in your account\'s currency.');
  if (allow.includes('register') && !owner?.email) throw new TypeError('allow: register needs owner, the details the domain is registered under.');

  return {
    ...openTools(registry),
    ...(api ? accountTools(api) : {}),
    ...(allow.includes('dns') ? dnsTools(api) : {}),
    ...(allow.includes('register') ? { registerDomain: registerTool(api, owner, most) } : {}),
    ...(allow.includes('renew') ? { renewDomain: renewTool(api, most) } : {}),
  };
}

// Public registries and public DNS: no key, nothing sent to ArabyHost.
const openTools = registry => ({
  domainExpiry: make('Read from the public registry when a domain expires, how many days are left and which registrar holds it. Works for any domain, whoever owns it.',
    z.object({ domain }),
    input => registry.expiry(cleanName(input.domain))),
  dnsLookup: make('Read the DNS records a domain or subdomain publishes right now.',
    z.object({ name: z.string().describe('A domain or subdomain, such as www.example.com'), type: z.enum(RECORD_TYPES).describe('The kind of record') }),
    ({ name, type }) => dnsLookup(cleanName(name), type)),
});

const accountTools = api => ({
  checkDomains: make('Check whether domain names are free to register, and what each costs for one year. Up to 20 names at once.',
    z.object({ domains: z.array(z.string()).min(1).max(20).describe(ENDING) }),
    async ({ domains }) => ({
      domains: (await api.checkMany([...new Set(domains.map(cleanName))])).map(d => ({
        domain: d.domain,
        available: d.available,
        ...(d.price ? { register: money(d.price.register, d.price.currency), renew: money(d.price.renew, d.price.currency) } : {}),
        ...(d.reason ? { reason: d.reason } : {}),
      })),
    })),
  myDomains: make('List the domains in this ArabyHost account with their status and expiry date, a hundred to a page.',
    z.object({
      status: z.enum(['active', 'expired', 'registering', 'transfer_pending']).optional().describe('Only the domains with this status'),
      page: z.number().int().min(1).optional().describe('Default 1'),
    }),
    async ({ status, page }) => {
      const { data, meta } = await api.domains({ per_page: 100, ...(status ? { status } : {}), ...(page ? { page } : {}) });
      return { domains: data.map(d => ({ domain: d.domain, status: d.status, expires_at: d.expires_at })), page: meta.page, pages: meta.last_page, total: meta.total };
    }),
  dnsRecords: make('List the DNS records of a domain in this ArabyHost account, with the id each record is removed by.',
    z.object({ domain }),
    async input => {
      const { active, records, nameservers } = await api.dns(split(input.domain)[0]);
      return { active, records, ...(active ? {} : { nameservers, note: 'This domain uses other nameservers, so its records are kept there.' }) };
    }),
});

// One full name instead of a domain and a host: small models swap the two.
const dnsTools = api => ({
  addDnsRecord: make('Add one DNS record to a domain in this ArabyHost account. The other records stay as they are.',
    z.object({
      name: z.string().describe('The full name the record is for, such as example.com or shop.example.com'),
      type: z.enum(['A', 'AAAA', 'CNAME', 'MX', 'TXT']),
      value: z.string().describe('The address, the target name or the text'),
      priority: z.number().int().min(0).max(65535).optional().describe('MX only'),
    }),
    ({ name, ...record }) => {
      const [zone, host] = split(name);
      return api.addDnsRecord(zone, { ...record, host });
    }),
  removeDnsRecord: make('Remove one DNS record from a domain in this ArabyHost account, by the id dnsRecords gives.',
    z.object({ domain, id: z.string().describe('The id of the record') }),
    input => api.removeDnsRecord(split(input.domain)[0], input.id)),
});

const registerTool = (api, owner, most) =>
  make(`Buy a free domain name. It is paid from the account's balance and cannot be undone. Orders above ${most} are refused.`,
    z.object({ domain, years }),
    async ({ domain: wanted, years: term = 1 }) => {
      const name = whole(wanted);
      const found = await api.check(name);
      if (!found.available || !found.price) return { error: `${name} cannot be registered.`, code: found.reason ?? 'not_available' };
      within(most, found.price.register, term, found.price.currency);
      return placed(await api.register(name, { requestId: order('register', name, term), contact: owner, years: term }));
    });

const renewTool = (api, most) =>
  make(`Add years to a domain in this ArabyHost account. It is paid from the account's balance and cannot be undone. Orders above ${most} are refused.`,
    z.object({ domain, years }),
    async ({ domain: wanted, years: term = 1 }) => {
      const name = whole(wanted);
      const { currency, tlds } = await api.prices([name.slice(name.indexOf('.') + 1)]);
      if (!tlds[0]) return { error: `${name} has an extension that is not sold.`, code: 'tld_unsupported' };
      within(most, tlds[0].renew, term, currency);
      return placed(await api.renew(name, { requestId: order('renew', name, term), years: term }));
    });

function within(most, price, years, currency) {
  const total = Number(price) * years;
  if (!(total <= most)) {
    const error = new Error(`This order would cost ${money(total.toFixed(2), currency)}, above the limit of ${most} set for this agent.`);
    error.code = 'above_limit';
    throw error;
  }
}

/**
 * One order number per name, action and day. A model that asks twice, or a run that starts again after a lost answer,
 * gets the first order back: the name is never paid for twice in a day.
 */
function order(action, name, years) {
  const day = new Date().toISOString().slice(0, 10);
  return `ai-${createHash('sha256').update([action, name, years, day].join('|')).digest('hex').slice(0, 40)}`;
}

function placed({ order: o, domain: bought, balance, warnings }) {
  return {
    order: o.id, domain: o.domain, action: o.action, status: o.status, charged: money(o.charged, o.currency), balance,
    ...(bought?.expires_at ? { expires_at: bought.expires_at } : {}),
    ...(warnings?.length ? { warnings } : {}),
    ...(o.status === 'pending' ? { note: 'The registry has not answered yet. Do not buy it again: the order settles by itself within about 20 minutes.' } : {}),
    ...(o.error ? { error: o.error } : {}),
  };
}

/** The two tools that need no key. */
export const domainTools = ({ registry = new Registry() } = {}) => openTools(registry);
