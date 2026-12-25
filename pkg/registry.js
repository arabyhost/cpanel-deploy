// The list, kept by IANA, of the registry that answers for each ending.
const LIST = 'https://data.iana.org/rdap/dns.json';
const DNS = 'https://cloudflare-dns.com/dns-query';
const DAY = 86_400_000;
const TIMEOUT = 15_000;

export const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'CAA', 'SOA'];
const NUMBER = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, CAA: 257 };

const list = value => (Array.isArray(value) ? value : []);

async function get(url, accept) {
  try {
    const response = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(TIMEOUT) });
    return { status: response.status, answer: response.ok ? await response.json() : void (await response.body?.cancel()) };
  } catch {
    return { status: 0 };
  }
}

/** Asks a domain's own registry, over RDAP, the public service that replaced WHOIS. */
export class Registry {
  constructor({ listUrl = LIST } = {}) {
    this.listUrl = listUrl;
    this.read = null;
  }

  async expiry(name) {
    const servers = await this.servers();
    if (!servers) return { domain: name, error: 'The list of registries did not answer. Try again later.' };
    const labels = name.split('.');
    const server = servers.get(labels.at(-1));
    // Many countries, and .edu, publish nothing over RDAP.
    if (!server) return { domain: name, expires_at: null, note: `The registry of .${labels.at(-1)} does not publish expiry dates.` };

    let found = { domain: name, registered: false, note: 'Nobody has this domain, or the registry does not know it.' };
    // shop.example.co.uk: first co.uk, which is nobody's domain, then example.co.uk.
    for (let take = 2; take <= Math.min(labels.length, 4); take++) {
      const domain = labels.slice(-take).join('.');
      const { status, answer } = await get(`${server}domain/${domain}`, 'application/rdap+json, application/json');
      if ([400, 404, 422].includes(status)) continue;
      if (status !== 200) return { domain, error: status === 429 ? 'The registry asks to slow down. Try again in a few minutes.' : 'The registry did not answer. Try again later.' };
      if (answer?.objectClassName !== 'domain') continue;
      const when = name => list(answer.events).find(e => e?.eventAction === name)?.eventDate ?? null;
      const expires = when('expiration');
      const time = Date.parse(expires ?? '');
      found = {
        domain, registered: true, registered_at: when('registration'), expires_at: expires,
        ...(Number.isNaN(time) ? { note: 'The registry does not publish the expiry date of this domain.' } : { days_left: Math.floor((time - Date.now()) / DAY) }),
        registrar: registrar(answer),
        status: list(answer.status),
      };
      if (!Number.isNaN(time)) break;
    }
    return found;
  }

  async servers() {
    if (this.read && Date.now() - this.read.at < DAY) return this.read.servers;
    const { status, answer } = await get(this.listUrl, 'application/json');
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
}

function registrar(answer) {
  for (const entity of list(answer.entities)) {
    if (!list(entity?.roles).includes('registrar')) continue;
    const line = list(entity.vcardArray?.[1]).find(l => l?.[0] === 'fn');
    if (typeof line?.[3] === 'string') return line[3].trim().slice(0, 100);
  }
  return null;
}

/** Public DNS over HTTPS. */
export async function dnsLookup(name, type, server = DNS) {
  if (!RECORD_TYPES.includes(type)) throw new Error(`type is one of ${RECORD_TYPES.join(', ')}.`);
  const { status, answer } = await get(`${server}?name=${encodeURIComponent(name)}&type=${type}`, 'application/dns-json');
  if (status !== 200) return { name, type, error: 'The DNS server did not answer. Try again.' };
  if (answer.Status === 3) return { name, type, exists: false, records: [] };
  if (answer.Status !== 0) return { name, type, error: 'The name servers of this domain did not answer.' };
  const records = list(answer.Answer).filter(r => r.type === NUMBER[type]).map(r => ({ value: type === 'TXT' ? text(r.data) : String(r.data).replace(/\.$/, ''), ttl: r.TTL }));
  return { name, type, exists: true, records };
}

// "first part" "second part" → one text
const text = data => (/^".*"$/s.test(data) ? data.slice(1, -1).replace(/" "/g, '') : data).replace(/\\(.)/g, '$1');
