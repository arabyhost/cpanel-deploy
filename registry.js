'use strict';

// The list, kept by IANA, of the registry that answers for each ending.
const LIST = 'https://data.iana.org/rdap/dns.json';
const DAY = 86_400_000;
const TIMEOUT = 15_000;

// What a registry says about a domain that does not work or is about to be lost. The worst comes first.
const TROUBLE = [
  ['delete', ['pending delete']],
  ['redemption', ['redemption period', 'pending restore']],
  ['hold', ['client hold', 'server hold']],
];

const nothing = note => ({ domain: null, expires: null, registrar: '', trouble: '', note });
const list = value => (Array.isArray(value) ? value : []);

/** Asks a domain's own registry when it expires, over RDAP, the public service that replaced WHOIS. */
class Registry {
  constructor({ listUrl = LIST, pauseMs = 1000 } = {}) {
    this.listUrl = listUrl;
    this.pauseMs = pauseMs;
    this.read = null;
  }

  /**
   * @param {string} name the domain itself, or any name under it
   * @returns {Promise<{domain: string|null, expires: Date|null, registrar: string, trouble: string, note: string}>}
   *   note: '' when all is known, 'unpublished' when the registry gives no date, 'unknown' when nobody has the domain,
   *   'no_ending' when there is no such ending, 'unreachable' when there was no answer today
   */
  async lookup(name) {
    const servers = await this.servers();
    if (!servers) return nothing('unreachable');
    const labels = name.split('.');
    const ending = labels.at(-1);
    const server = servers.get(ending);
    if (!server) {
      // Every ending of two letters is a country's, and so are the ones here in other alphabets. Many countries, and .edu,
      // publish nothing over RDAP.
      return nothing(/^(?:[a-z]{2}|xn--.+|edu|mil)$/.test(ending) ? 'unpublished' : 'no_ending');
    }

    let found = nothing('unknown');
    // shop.example.co.uk: first co.uk, which is nobody's domain, then example.co.uk. Some registries answer for co.uk too,
    // without a date, so an answer like that is only taken when no longer name has one.
    for (let take = 2; take <= Math.min(labels.length, 4); take++) {
      const domain = labels.slice(-take).join('.');
      await new Promise(done => setTimeout(done, this.pauseMs));
      const { status, answer } = await this.get(`${server}domain/${domain}`);
      if ([400, 404, 422].includes(status)) continue;
      if (status !== 200) return nothing('unreachable');
      if (answer?.objectClassName !== 'domain') continue;

      const expires = expiry(answer);
      found = { domain, expires, registrar: registrar(answer), trouble: trouble(answer), note: expires ? '' : 'unpublished' };
      if (expires) break;
    }
    return found;
  }

  async servers() {
    if (this.read && Date.now() - this.read.at < DAY) return this.read.servers;
    const { status, answer } = await this.get(this.listUrl);
    if (status !== 200) return this.read?.servers ?? null;
    const servers = new Map();
    for (const service of list(answer?.services)) {
      const addresses = list(service?.[1]).filter(a => typeof a === 'string');
      const address = addresses.find(a => a.startsWith('https://')) ?? addresses[0];
      if (address) for (const ending of list(service[0])) servers.set(String(ending).toLowerCase(), address.replace(/\/*$/, '/'));
    }
    if (!servers.size) return this.read?.servers ?? null;
    this.read = { at: Date.now(), servers };
    return servers;
  }

  async get(url) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/rdap+json, application/json' },
        signal: AbortSignal.timeout(TIMEOUT),
      });
      return { status: response.status, answer: response.ok ? await response.json() : void (await response.body?.cancel()) };
    } catch {
      return { status: 0 };
    }
  }
}

function expiry(answer) {
  for (const event of list(answer.events)) {
    if (event?.eventAction === 'expiration') {
      const date = new Date(event.eventDate);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  return null;
}

function registrar(answer) {
  for (const entity of list(answer.entities)) {
    if (!list(entity?.roles).includes('registrar')) continue;
    const line = list(entity.vcardArray?.[1]).find(l => l?.[0] === 'fn');
    if (typeof line?.[3] === 'string') return line[3].trim().slice(0, 100);
  }
  return '';
}

function trouble(answer) {
  const status = list(answer.status).map(s => String(s).toLowerCase());
  return TROUBLE.find(([, words]) => words.some(word => status.includes(word)))?.[0] ?? '';
}

module.exports = { Registry };
