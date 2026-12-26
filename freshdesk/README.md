# ArabyHost Domain Check for Freshdesk

An app in the ticket sidebar. It takes the domain out of the requester's email address and shows when it
expires, who registered it, where its email goes and what is missing from its DNS records. The agent can
write any other domain. Nothing to set up, no account and no key.

It has no server of its own. The agent's browser asks two public services:

| | |
|---|---|
| Read from Freshdesk | ticket number; the requester's email address; the agent's language |
| Sent out | the domain only, never the address: to the registry of its ending (RDAP) and to Google Public DNS (`dns.google`) |
| Kept | nothing, neither in the browser nor elsewhere |
| On uninstall | nothing to undo |

The calls use `fetch` and not a request template, because a template names one host and every ending has its
own registry: `app/registries.js` lists them, from IANA's public list. No call carries a credential.

An address at a shared mail service, such as gmail.com, is not looked up.

Questions: support@arabyhost.com
