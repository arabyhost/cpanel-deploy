import type { Tool } from 'ai';
import type { Contact, DomainReseller } from '@arabyhost/domain-reseller';

export interface ArabyHostToolsOptions {
  /** Your ArabyHost domain API key (ahdp_…). Leave it out to use only domainExpiry and dnsLookup. */
  key?: string;
  /** What the agent may change. Default: nothing. */
  allow?: Array<'dns' | 'register' | 'renew'>;
  /** The details new domains are registered under. Needed for 'register'. */
  owner?: Contact;
  /** The most one order may cost, in your account's currency. Needed for 'register' and 'renew'. */
  maxPrice?: number;
  /** A client you already made, instead of a key. */
  client?: DomainReseller;
}

/** What a tool answers when it refuses or fails. The model reads it and can try again. */
export interface Refusal { error: string; code?: string }

export type RecordType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'TXT' | 'CAA' | 'SOA';
export interface Expiry {
  domain: string;
  registered?: boolean;
  registered_at?: string | null;
  expires_at?: string | null;
  days_left?: number;
  registrar?: string | null;
  status?: string[];
  note?: string;
}

/** The two tools that need no key. */
export type DomainTools = {
  domainExpiry: Tool<{ domain: string }, Expiry | Refusal>;
  dnsLookup: Tool<{ name: string; type: RecordType }, { name: string; type: string; exists: boolean; records: Array<{ value: string; ttl: number }> } | Refusal>;
};

/** Every tool. The ones your options leave out are undefined. */
export type ArabyHostTools = DomainTools & {
  checkDomains: Tool<{ domains: string[] }, { domains: Array<{ domain: string; available: boolean; register?: string; renew?: string; reason?: string }> } | Refusal>;
  myDomains: Tool<{ status?: 'active' | 'expired' | 'registering' | 'transfer_pending'; page?: number }, { domains: Array<{ domain: string; status: string; expires_at: string | null }>; page: number; pages: number; total: number } | Refusal>;
  dnsRecords: Tool<{ domain: string }, { active: boolean; records: unknown[]; nameservers?: string[]; note?: string } | Refusal>;
  addDnsRecord: Tool<{ name: string; type: 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT'; value: string; priority?: number }, unknown>;
  removeDnsRecord: Tool<{ domain: string; id: string }, unknown>;
  registerDomain: Tool<{ domain: string; years?: number }, Purchase | Refusal>;
  renewDomain: Tool<{ domain: string; years?: number }, Purchase | Refusal>;
};

export interface Purchase {
  order: number;
  domain: string;
  action: string;
  status: string;
  charged: string;
  balance: string;
  expires_at?: string;
  warnings?: string[];
  note?: string;
}

/** Domain tools for the AI SDK. */
export declare function arabyHostTools(options?: ArabyHostToolsOptions): ArabyHostTools;

/** Only the two tools that need no key. */
export declare function domainTools(): DomainTools;
