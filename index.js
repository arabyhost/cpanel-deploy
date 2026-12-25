import { createHash } from 'node:crypto';
import { BaseToolkit, tool } from '@langchain/core/tools';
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
const answering = run => async (input, config) => {
  try {
    return JSON.stringify(await run(input ?? {}, config));
  } catch (error) {
    return JSON.stringify({ error: error?.message || 'The tool did not get an answer.', ...(error?.code ? { code: error.code } : {}) });
  }
};

const make = (name, description, properties, required, run) =>
  tool(answering(run), { name, description, schema: { type: 'object', properties, required, additionalProperties: false } });

const money = (price, currency) => `${price} ${currency}`;

/** Domain tools for a LangChain agent. Without a key: expiry dates and DNS. With an ArabyHost key: prices, your names, DNS changes and purchases. */
export class ArabyHostDomainToolkit extends BaseToolkit {
  constructor({ key, allow = [], owner, maxPrice, client, registry } = {}) {
    super();
    for (const right of allow) if (!WRITES.includes(right)) throw new TypeError(`allow: "${right}" is not one of ${WRITES.join(', ')}.`);
    const api = client ?? (key ? new DomainReseller(key) : null);
    if (allow.length && !api) throw new TypeError('allow needs a key.');
    const buys = allow.includes('register') || allow.includes('renew');
    if (buys && !(Number(maxPrice) > 0)) throw new TypeError('allow: register and renew need maxPrice, the most one order may cost in your account\'s currency.');
    if (allow.includes('register') && !owner?.email) throw new TypeError('allow: register needs owner, the details the domain is registered under.');

    this.api = api;
    this.owner = owner;
    this.maxPrice = Number(maxPrice);
    this.registry = registry ?? new Registry();
    this.tools = [
      ...this.#open(),
      ...(api ? this.#read() : []),
      ...(allow.includes('dns') ? this.#dns() : []),
      ...(allow.includes('register') ? [this.#register()] : []),
      ...(allow.includes('renew') ? [this.#renew()] : []),
    ];
  }

  // Public registries and public DNS: no key, nothing sent to ArabyHost.
  #open() {
    return [
      make('domain_expiry', 'Read from the public registry when a domain expires, how many days are left and which registrar holds it. Works for any domain, whoever owns it.',
        { domain: { type: 'string', description: ENDING } }, ['domain'],
        ({ domain }) => this.registry.expiry(cleanName(domain))),
      make('dns_lookup', 'Read the DNS records a domain or subdomain publishes right now.',
        { name: { type: 'string', description: 'A domain or subdomain, such as www.example.com' }, type: { type: 'string', enum: RECORD_TYPES, description: 'The kind of record' } }, ['name', 'type'],
        ({ name, type }) => dnsLookup(cleanName(name), type)),
    ];
  }

  #read() {
    return [
      make('check_domains', 'Check whether domain names are free to register, and what each costs for one year. Up to 20 names at once.',
        { domains: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20, description: ENDING } }, ['domains'],
        async ({ domains }) => (await this.api.checkMany([...new Set(domains.map(cleanName))].slice(0, 20))).map(d => ({
          domain: d.domain,
          available: d.available,
          ...(d.price ? { register: money(d.price.register, d.price.currency), renew: money(d.price.renew, d.price.currency) } : {}),
          ...(d.reason ? { reason: d.reason } : {}),
        }))),
      make('my_domains', 'List the domains in this ArabyHost account with their status and expiry date, a hundred to a page.',
        { status: { type: 'string', enum: ['active', 'expired', 'registering', 'transfer_pending'], description: 'Only the domains with this status' }, page: { type: 'integer', minimum: 1, description: 'Default 1' } }, [],
        async ({ status, page }) => {
          const { data, meta } = await this.api.domains({ per_page: 100, ...(status ? { status } : {}), ...(page ? { page } : {}) });
          return { domains: data.map(d => ({ domain: d.domain, status: d.status, expires_at: d.expires_at })), page: meta.page, pages: meta.last_page, total: meta.total };
        }),
      make('dns_records', 'List the DNS records of a domain in this ArabyHost account, with the id each record is removed by.',
        { domain: { type: 'string', description: ENDING } }, ['domain'],
        async ({ domain }) => {
          const { active, records, nameservers } = await this.api.dns(split(domain)[0]);
          return { active, records, ...(active ? {} : { nameservers, note: 'This domain uses other nameservers, so its records are kept there.' }) };
        }),
    ];
  }

  #dns() {
    // One full name instead of a domain and a host: small models swap the two.
    return [
      make('add_dns_record', 'Add one DNS record to a domain in this ArabyHost account. The other records stay as they are.',
        {
          name: { type: 'string', description: 'The full name the record is for, such as example.com or shop.example.com' },
          type: { type: 'string', enum: ['A', 'AAAA', 'CNAME', 'MX', 'TXT'] },
          value: { type: 'string', description: 'The address, the target name or the text' },
          priority: { type: 'integer', minimum: 0, maximum: 65535, description: 'MX only' },
        }, ['name', 'type', 'value'],
        ({ name, ...record }) => {
          const [domain, host] = split(name);
          return this.api.addDnsRecord(domain, { ...record, host });
        }),
      make('remove_dns_record', 'Remove one DNS record from a domain in this ArabyHost account, by the id dns_records gives.',
        { domain: { type: 'string', description: ENDING }, id: { type: 'string', description: 'The id of the record' } }, ['domain', 'id'],
        ({ domain, id }) => this.api.removeDnsRecord(split(domain)[0], id)),
    ];
  }

  #register() {
    return make('register_domain', `Buy a free domain name. It is paid from the account's balance and cannot be undone. Orders above ${this.maxPrice} are refused.`,
      { domain: { type: 'string', description: ENDING }, years: { type: 'integer', minimum: 1, maximum: 10, description: 'Default 1' } }, ['domain'],
      async ({ domain, years = 1 }) => {
        const name = whole(domain);
        const found = await this.api.check(name);
        if (!found.available || !found.price) return { error: `${name} cannot be registered.`, code: found.reason ?? 'not_available' };
        this.#within(found.price.register, years, found.price.currency);
        return placed(await this.api.register(name, { requestId: order('register', name, years), contact: this.owner, years }));
      });
  }

  #renew() {
    return make('renew_domain', `Add years to a domain in this ArabyHost account. It is paid from the account's balance and cannot be undone. Orders above ${this.maxPrice} are refused.`,
      { domain: { type: 'string', description: ENDING }, years: { type: 'integer', minimum: 1, maximum: 10, description: 'Default 1' } }, ['domain'],
      async ({ domain, years = 1 }) => {
        const name = whole(domain);
        const { currency, tlds } = await this.api.prices([name.slice(name.indexOf('.') + 1)]);
        if (!tlds[0]) return { error: `${name} has an extension that is not sold.`, code: 'tld_unsupported' };
        this.#within(tlds[0].renew, years, currency);
        return placed(await this.api.renew(name, { requestId: order('renew', name, years), years }));
      });
  }

  #within(price, years, currency) {
    const total = Number(price) * years;
    if (!(total <= this.maxPrice)) {
      const error = new Error(`This order would cost ${money(total.toFixed(2), currency)}, above the limit of ${this.maxPrice} set for this agent.`);
      error.code = 'above_limit';
      throw error;
    }
  }
}

/**
 * One order number per name, action and day. A model that asks twice, or a run that starts again after a lost answer,
 * gets the first order back: the name is never paid for twice in a day.
 */
function order(action, name, years) {
  const day = new Date().toISOString().slice(0, 10);
  return `lc-${createHash('sha256').update([action, name, years, day].join('|')).digest('hex').slice(0, 40)}`;
}

function placed({ order: o, domain, balance, warnings }) {
  return {
    order: o.id, domain: o.domain, action: o.action, status: o.status, charged: money(o.charged, o.currency), balance,
    ...(domain?.expires_at ? { expires_at: domain.expires_at } : {}),
    ...(warnings?.length ? { warnings } : {}),
    ...(o.status === 'pending' ? { note: 'The registry has not answered yet. Do not buy it again: the order settles by itself within about 20 minutes.' } : {}),
    ...(o.error ? { error: o.error } : {}),
  };
}

/** The two tools that need no key. */
export const domainTools = options => new ArabyHostDomainToolkit(options).getTools();
