/** Money, as a string with two decimals, in your account's currency. */
export type Money = string;
export type Currency = 'EGP' | 'USD';

export interface Price {
  register: Money;
  renew: Money;
  transfer: Money;
}

export interface Availability {
  domain: string;
  /** `null` when the registry did not answer: ask again. */
  available: boolean | null;
  premium?: boolean;
  /** Why the name cannot be sold. */
  reason?: 'not_available' | 'premium' | 'taken' | 'tld_unsupported' | 'try_again' | null;
  price?: Price & { currency: Currency };
  min_years?: number;
  max_years?: number;
}

/** The owner of the name: your customer, not you. */
export interface Contact {
  name: string;
  email: string;
  /** Calling code, such as +20. */
  phone_cc: string;
  phone: string;
  address: string;
  city: string;
  zip: string;
  /** Two letters, such as EG. */
  country: string;
  /** Your system has already confirmed this email with a link or a code. */
  email_verified?: boolean;
}

export interface DnsRecord {
  type: 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT';
  /** `@` for the name itself, or www, mail, *. */
  host: string;
  value: string;
  /** MX only. */
  priority?: number;
  /** Its id in the name's set, for removeDnsRecord(). Never sent. */
  id?: string;
}

export interface Forward {
  url: string;
  permanent?: boolean;
}

export interface DnsSet {
  records: DnsRecord[];
  forward?: Forward | null;
}

export interface DnsState extends DnsSet {
  domain: string;
  active: boolean;
  nameservers: string[];
}

export interface Pointing {
  mode: 'nameservers' | 'dns' | null;
  nameservers?: string[];
  records?: DnsRecord[];
  forward?: Forward | null;
}

export interface Domain {
  domain: string;
  status: 'registering' | 'active' | 'transfer_pending' | 'expired' | 'gone';
  expires_at: string | null;
  registered_at: string | null;
  nameservers: string[];
  dns: DnsSet | null;
  locked: boolean | null;
  privacy: boolean | null;
}

export interface Order {
  id: number;
  action: 'register' | 'transfer' | 'renew';
  domain: string;
  years: number;
  /** Follow a `pending` order with order(id), and do not buy the name again meanwhile. */
  status: 'pending' | 'done' | 'failed';
  request_id: string | null;
  currency: Currency;
  charged: Money;
  paid: Money;
  settled: boolean;
  error: string | null;
  created_at: string;
}

export interface Placed {
  order: Order;
  domain: Domain | null;
  balance: Money;
  warnings?: string[];
}

export interface Account {
  name: string;
  currency: Currency;
  balance: Money;
  pricing: { markup_percent: number; markup_fixed_per_year: Money; usd_rate: string | null };
  daily_limit: string | null;
  spent_today: Money;
  defaults: Pointing | null;
}

export interface PriceList {
  currency: Currency;
  per: 'year';
  tlds: Array<Price & { tld: string; min_years: number; max_years: number }>;
}

export interface Page<T> {
  data: T[];
  meta: { page: number; per_page: number; total: number; last_page: number };
}

export interface Options {
  /** Language of the error messages. */
  language?: 'en' | 'ar';
  /** How many times a call without an answer is sent again. */
  retries?: number;
  /** Your own HTTP client, called like the global fetch. */
  fetch?: typeof globalThis.fetch;
}

export interface Purchase {
  /** Your own number for this purchase, up to 64 letters, digits and . _ : -. The same number is never charged twice. */
  requestId: string | number;
}

export class DomainReseller {
  constructor(key: string, options?: Options);

  account(): Promise<Account>;
  prices(tlds?: string[]): Promise<PriceList>;
  check(domain: string): Promise<Availability>;
  checkMany(domains: Iterable<string>): Promise<Availability[]>;

  register(domain: string, order: Purchase & { contact: Contact; years?: number; privacy?: boolean; nameservers?: string[]; dns?: DnsSet }): Promise<Placed>;
  transfer(domain: string, order: Purchase & { authCode: string; contact: Contact; nameservers?: string[]; dns?: DnsSet }): Promise<Placed>;
  renew(domain: string, order: Purchase & { years?: number }): Promise<Placed>;

  domains(filters?: { status?: Domain['status']; page?: number; per_page?: number }): Promise<Page<Domain>>;
  eachDomain(filters?: { status?: Domain['status'] }): AsyncGenerator<Domain, void, undefined>;
  domain(domain: string, options?: { refresh?: boolean }): Promise<Domain>;

  setNameservers(domain: string, nameservers: Iterable<string>): Promise<Domain>;
  dns(domain: string): Promise<DnsState>;
  setDns(domain: string, records: Iterable<DnsRecord>, forward?: Forward | null): Promise<DnsState>;
  addDnsRecord(domain: string, record: DnsRecord): Promise<{ domain: string; record: DnsRecord & { id: string } }>;
  removeDnsRecord(domain: string, id: string): Promise<{ domain: string; removed: string }>;
  contact(domain: string): Promise<{ domain: string; contact: Contact }>;
  setContact(domain: string, contact: Contact): Promise<Domain>;
  setPrivacy(domain: string, enabled: boolean): Promise<Domain>;
  lock(domain: string): Promise<Domain>;
  authCode(domain: string): Promise<{ domain: string; auth_code: string; locked: boolean }>;

  orders(filters?: { domain?: string; page?: number }): Promise<Page<Order>>;
  eachOrder(filters?: { domain?: string }): AsyncGenerator<Order, void, undefined>;
  order(id: number): Promise<Order>;

  defaults(): Promise<{ defaults: Pointing | null }>;
  setDefaults(pointing: Pointing): Promise<{ defaults: Pointing | null }>;
}

export class DomainResellerError extends Error {
  /** Stable: build your logic on it. `insufficient_balance`, `not_available`, `no_answer`, … */
  readonly code: string;
  /** The HTTP status, or 0 when no answer came. */
  readonly status: number;
  /** The whole error: price, balance, fields, retry_after, order, … */
  readonly details: Record<string, any>;
}

export const VERSION: string;
export default DomainReseller;
