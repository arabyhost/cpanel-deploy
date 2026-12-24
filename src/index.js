'use strict';

const { version: VERSION } = require('../package.json');

const BASE = 'https://panel.arabyhost.com/api/partner/v1';
/** Purchases wait for the registry, which can take up to a minute. */
const PURCHASE_TIMEOUT = 90_000;
const TIMEOUT = 30_000;

/**
 * The API answered with an error. Decide by `code` (`insufficient_balance`, `not_available`, …), never by the message.
 * `no_answer` means the API could not be reached: a purchase can be sent again with the same request id.
 */
class DomainResellerError extends Error {
  constructor(code, message, status = 0, details = {}, options) {
    super(message, options);
    this.name = 'DomainResellerError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** The ArabyHost domain reseller API: https://arabyhost.com/en/domain-reseller/docs/ */
class DomainReseller {
  #key;
  #language;
  #retries;
  #fetch;

  constructor(key, { language = 'en', retries = 2, fetch = globalThis.fetch } = {}) {
    if (typeof key !== 'string' || !key.startsWith('ahdp_')) {
      throw new TypeError('The key of the domain API starts with "ahdp_". Create one on the Domain API page of your ArabyHost panel.');
    }
    this.#key = key;
    this.#language = language;
    this.#retries = retries;
    this.#fetch = fetch;
  }

  /** Your balance, price terms, daily limit and default pointing. */
  account() {
    return this.#data('GET', '/account');
  }

  /** Your price for every extension, per year, or for some of them: prices(['com', 'net']). */
  prices(tlds = []) {
    return this.#data('GET', '/prices', { query: tlds.length ? { tld: tlds.join(',') } : {} });
  }

  /** Whether one name can be registered, and its price. */
  async check(domain) {
    return (await this.checkMany([domain]))[0];
  }

  /** Up to 50 names in one call. */
  checkMany(domains) {
    return this.#data('POST', '/domains/check', { body: { domains: [...domains] } });
  }

  /**
   * Registers a name and takes its price from your balance.
   *
   * `requestId` is your own number for this purchase, an invoice number for example. The API answers the same id with
   * the same order, so a call that is sent again never buys or charges twice.
   */
  register(domain, { contact, requestId, ...options }) {
    return this.#buy('/domains', { domain, contact, ...options }, requestId);
  }

  /** Starts a transfer from another registrar. It usually takes 5 to 7 days: follow it with domain(). */
  transfer(domain, { authCode, contact, requestId, ...options }) {
    return this.#buy('/domains/transfer', { domain, auth_code: authCode, contact, ...options }, requestId);
  }

  /** Renews a name. Names are never renewed by themselves. */
  renew(domain, { requestId, years = 1 }) {
    return this.#buy(path(domain, 'renew'), { years }, requestId);
  }

  /** One page of your names, with `data` and `meta` (page, per_page, total, last_page). */
  domains(filters = {}) {
    return this.#call('GET', '/domains', { query: filters });
  }

  /** Every name of yours, page after page: for await (const name of reseller.eachDomain()) … */
  eachDomain(filters = {}) {
    return this.#each('/domains', { per_page: 100, ...filters });
  }

  /** One name. With `refresh`, its dates and lock are read from the registry now. */
  domain(domain, { refresh = false } = {}) {
    return this.#data('GET', path(domain), { query: refresh ? { refresh: 1 } : {} });
  }

  /** 2 to 13 nameservers. */
  setNameservers(domain, nameservers) {
    return this.#data('PUT', path(domain, 'nameservers'), { body: { nameservers: [...nameservers] } });
  }

  /** The name's DNS records and forwarding, when it uses records. */
  dns(domain) {
    return this.#data('GET', path(domain, 'dns'));
  }

  /** Replaces the whole set of records: send every record the name should have. */
  setDns(domain, records, forward = null) {
    return this.#data('PUT', path(domain, 'dns'), { body: { records: [...records], forward } });
  }

  /** Adds one record and leaves the others as they are. */
  addDnsRecord(domain, record) {
    return this.#data('POST', path(domain, 'dns/records'), { body: record });
  }

  /** Removes one record, by the id that dns() gives. */
  removeDnsRecord(domain, id) {
    return this.#data('DELETE', path(domain, `dns/records/${encodeURIComponent(id)}`));
  }

  /** The owner's details as you last sent them. */
  contact(domain) {
    return this.#data('GET', path(domain, 'contact'));
  }

  setContact(domain, contact) {
    return this.#data('PUT', path(domain, 'contact'), { body: { contact } });
  }

  setPrivacy(domain, enabled) {
    return this.#data('PUT', path(domain, 'privacy'), { body: { enabled } });
  }

  lock(domain) {
    return this.#data('POST', path(domain, 'lock'), { body: {} });
  }

  /** The code that moves a name to another registrar. Asking for it unlocks the name. */
  authCode(domain) {
    return this.#data('GET', path(domain, 'auth-code'));
  }

  /** One page of your orders, with `data` and `meta`. */
  orders(filters = {}) {
    return this.#call('GET', '/orders', { query: filters });
  }

  eachOrder(filters = {}) {
    return this.#each('/orders', filters);
  }

  order(id) {
    return this.#data('GET', `/orders/${encodeURIComponent(id)}`);
  }

  /** Where new names point when an order does not say. */
  defaults() {
    return this.#data('GET', '/defaults');
  }

  /** `mode` with nameservers, or with records and forward; { mode: null } clears it. */
  setDefaults(pointing) {
    return this.#data('PUT', '/defaults', { body: pointing });
  }

  async #buy(where, body, requestId) {
    const id = String(requestId ?? '').trim();
    if (!id) {
      throw new TypeError('A purchase needs your own requestId: without one, a call that is sent again could buy twice.');
    }
    return this.#data('POST', where, { body: { request_id: id, ...body }, timeout: PURCHASE_TIMEOUT });
  }

  async *#each(where, filters) {
    let last = 1;
    for (let page = 1; page <= last; page++) {
      const answer = await this.#call('GET', where, { query: { ...filters, page } });
      yield* answer.data;
      last = answer.meta?.last_page ?? 1;
    }
  }

  async #data(method, where, options) {
    return (await this.#call(method, where, options)).data;
  }

  // Every call here may be sent again when no answer came: reads and settings by nature, purchases by their request id.
  async #call(method, where, { query = {}, body, timeout = TIMEOUT } = {}) {
    const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value != null)).toString();
    const request = {
      method,
      headers: {
        Authorization: `Bearer ${this.#key}`,
        Accept: 'application/json',
        'Accept-Language': this.#language,
        'User-Agent': `ArabyHost-Node/${VERSION} Node/${process.versions.node}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    };

    for (let attempt = 0; ; attempt++) {
      let status;
      let text;
      try {
        const answer = await this.#fetch(`${BASE}${where}${search && `?${search}`}`, { ...request, signal: AbortSignal.timeout(timeout) });
        status = answer.status;
        text = await answer.text();
      } catch (cause) {
        if (attempt < this.#retries) continue;
        throw new DomainResellerError('no_answer', `No answer from the ArabyHost domain API: ${cause.message}`, 0, {}, { cause });
      }
      return read(status, text);
    }
  }
}

function read(status, text) {
  let answer;
  try {
    answer = JSON.parse(text);
  } catch {
    answer = null;
  }
  if (status >= 200 && status < 300 && typeof answer?.data === 'object' && answer.data !== null) return answer;

  const error = answer?.error ?? {};
  throw new DomainResellerError(error.code ?? `http_${status}`, error.message ?? `The answer could not be read (HTTP ${status}).`, status, error);
}

function path(domain, action = '') {
  return `/domains/${encodeURIComponent(domain)}${action && `/${action}`}`;
}

module.exports = { DomainReseller, DomainResellerError, VERSION };
