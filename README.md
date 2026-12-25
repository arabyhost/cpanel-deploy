# Domain tools for LangChain

Let a [LangChain](https://docs.langchain.com/oss/javascript/langchain/overview) agent answer "when does this domain expire?" from the registry instead of from memory, look up DNS, find a free name with its price, and, when you allow it, change DNS records or buy the name.

```bash
npm install @arabyhost/langchain @langchain/core
```

```js
import { createAgent } from 'langchain';
import { domainTools } from '@arabyhost/langchain';

const agent = createAgent({ model, tools: domainTools() });

await agent.invoke({ messages: [{ role: 'user', content: 'When does iana.org expire, and who is its registrar?' }] });
```

These two tools need no key and no account:

| Tool | What it does |
| --- | --- |
| `domain_expiry` | Reads the expiry date, days left, registrar and status of any domain from its own registry, over RDAP |
| `dns_lookup` | Reads A, AAAA, CNAME, MX, NS, TXT, CAA or SOA records over DNS over HTTPS (Cloudflare) |

Some country registries, `.eg` and `.sa` among them, publish no dates. The tool then says so instead of guessing.

## With an ArabyHost key

[ArabyHost](https://arabyhost.com/en/) sells domains through an [API for resellers](https://arabyhost.com/en/domain-reseller/). A key adds three tools that only read:

```js
import { ArabyHostDomainToolkit } from '@arabyhost/langchain';

const domains = new ArabyHostDomainToolkit({ key: process.env.ARABYHOST_DOMAIN_KEY });
const agent = createAgent({ model, tools: domains.getTools() });
```

| Tool | What it does |
| --- | --- |
| `check_domains` | Whether up to 20 names are free, and what each costs to register and renew |
| `my_domains` | The domains in your account, with status and expiry date |
| `dns_records` | The DNS records of one of them |

**Try it now with the key `ahdp_test`.** It answers from sample data, with a balance that is not money, so you can build and test the whole agent before you open an account.

## Letting it change things

Nothing changes until you name the right in `allow`:

```js
new ArabyHostDomainToolkit({
  key: process.env.ARABYHOST_DOMAIN_KEY,
  allow: ['dns', 'register', 'renew'],
  maxPrice: 20,
  owner: {
    name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567',
    address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG',
  },
});
```

| Right | Adds | Limits |
| --- | --- | --- |
| `dns` | `add_dns_record`, `remove_dns_record` | One record at a time; the others stay as they are |
| `register` | `register_domain` | Costs at most `maxPrice`. The owner comes from your code, not from the model |
| `renew` | `renew_domain` | Costs at most `maxPrice` |

`maxPrice` is in your account's currency and covers a whole order: three years at 10.00 is 30.00. The tool reads the price first and refuses above the limit.

**A name is paid for once a day at most.** The order number is made from the name, the action, the years and the date. A model that calls the tool twice, or a run that starts again after a lost answer, gets the first order back.

To see each purchase before it happens, put `register_domain` and `renew_domain` behind LangChain's [human-in-the-loop middleware](https://docs.langchain.com/oss/javascript/langchain/human-in-the-loop).

## Good to know

- Tools take and return plain JSON, so they work with any model that can call tools, in LangChain.js and LangGraph.js.
- A refusal comes back to the model as `{"error": …, "code": …}` and the run goes on.
- Domain names are in Latin letters.
- Node.js 20 or newer, `@langchain/core` 1.x. Use it on a server: the key must not reach a browser.
- Without a key, nothing is sent to ArabyHost.

LangChain is a trademark of LangChain, Inc., which has no part in this package.

## Help

Guide in Arabic and English: [Domain tools for AI agents](https://arabyhost.com/en/guides/domain-tools-for-ai-agents/). Questions: [support@arabyhost.com](mailto:support@arabyhost.com) or an [issue](https://github.com/arabyhost/langchain-domains/issues).

MIT licence.
