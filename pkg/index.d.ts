import { BaseToolkit, StructuredToolInterface } from '@langchain/core/tools';
import type { Contact, DomainReseller } from '@arabyhost/domain-reseller';

export interface ArabyHostDomainToolkitOptions {
  /** Your ArabyHost domain API key (ahdp_…). Leave it out to use only domain_expiry and dns_lookup. */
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

/** Domain tools for a LangChain agent. */
export declare class ArabyHostDomainToolkit extends BaseToolkit {
  constructor(options?: ArabyHostDomainToolkitOptions);
  tools: StructuredToolInterface[];
}

/** The same tools as a plain array. */
export declare function domainTools(options?: ArabyHostDomainToolkitOptions): StructuredToolInterface[];
