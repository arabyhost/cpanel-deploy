# n8n-nodes-arabyhost

[n8n](https://n8n.io) community nodes for the domain API of [ArabyHost](https://arabyhost.com/en/), a web host and domain seller for Egypt and the Arab world.

- **ArabyHost**: search, register, renew and transfer domains, change nameservers and owner details, and manage DNS records.
- **ArabyHost Trigger**: starts a workflow some days before a domain expires, when a domain changes status, or when your balance runs low.

The ArabyHost node also works as a tool for the AI Agent node.

## Installation

In n8n, open **Settings → Community Nodes → Install** and enter:

```
n8n-nodes-arabyhost
```

See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/) for other ways to install it.

## Credentials

The nodes use one credential, **ArabyHost Domain API**, which holds an API key (`ahdp_…`).

1. [Open an account](https://panel.arabyhost.com/register) and send the short request on the **Domain reseller** page of the panel. ArabyHost reviews it within a working day and emails you.
2. On the same page, now **Domain API**, create a key and copy it. The key is shown once.
3. In n8n, create an **ArabyHost Domain API** credential and paste the key. n8n tests it by reading your account.

A key can be held to the addresses you choose. n8n Cloud calls from several addresses, so either leave the key open to all or add [n8n Cloud's addresses](https://docs.n8n.io/manage-cloud/cloud-ip/) to it.

Purchases are paid from the balance you add on that page.

## Operations

**Domain**
- **Check Availability**: up to 50 names at once. Each comes out as its own item, with its price when the extension is sold.
- **Register**: buys a domain in the name of the owner whose details you enter.
- **Renew**: adds years.
- **Transfer In**: moves a domain here from another registrar with its transfer code.
- **Get**, **Get Many** (filtered by status), **Get Owner**, **Get Transfer Code** (this unlocks the domain).
- **Update Nameservers**, **Update Owner**, **Update Privacy**, **Lock**.

**DNS Record**
- **Create**, **Delete**, **Get Many**: the A, AAAA, CNAME, MX and TXT records of a domain that uses ArabyHost's DNS. Creating or deleting one record leaves the others as they are.

**Order**
- **Get**, **Get Many**: every registration, renewal and transfer, with what was charged.

**Price**
- **Get Many**: what you pay to register, renew and transfer each extension. Filter by extension to get only the ones you sell.

**Account**
- **Get**: the balance, what was spent today and the default nameservers.

**Simplify** is on by default where an answer has more than ten fields: Register, Renew and Transfer In return the order's number, status, price, new balance, expiry date and warnings. Turn it off for the full answer.

## Buying without paying twice

Every purchase carries a **Request ID**. ArabyHost answers a repeated ID with the first order instead of buying again.

- Leave the field empty and the node makes an ID from the workflow, the execution, the node and the domain. **Retry On Fail** and a dropped connection are then safe.
- Set it yourself, for example to an invoice number, when two executions could buy the same thing.

A purchase whose `status` is `pending` is waiting for the registry. Read it again with **Order → Get** after a few minutes: it becomes `done`, or `failed` with the charge given back.

## Trigger

**ArabyHost Trigger** asks the API at the times you set under **Poll Times**.

| Trigger on | Starts the workflow |
| --- | --- |
| Domain Expiring Soon | once for each domain when it has the chosen number of days left or fewer, with `days_left`. A renewed domain is told about again before its next date. |
| Domain Status Changed | when a domain becomes active, expires or leaves, with `previous_status`. The first check only takes note of the domains. |
| Balance Low | once when the balance falls below the amount, and again only after it has been above it |

Once an hour is often enough for expiry dates and the balance.

## Examples

**Renew on time.** ArabyHost Trigger (Domain Expiring Soon, 14 days) → IF `{{ $json.domain }}` belongs to a customer who paid → ArabyHost (Domain → Renew, Domain By Name `{{ $json.domain }}`).

**Search from a form.** n8n Form Trigger (one text field) → ArabyHost (Domain → Check Availability) → a table with `domain`, `available` and `price.register`.

**A proof record for a certificate.** ArabyHost (DNS Record → Create, Type TXT, Host `_acme-challenge`) → your certificate step → ArabyHost (DNS Record → Delete with the `id` the first step returned).

## When a call is refused

The node stops with ArabyHost's code and message, and says what to do next. `insufficient_balance`, for example, shows the price and your balance, and `rate_limited` shows how many seconds to wait. With **On Error → Continue**, the item goes on with the message in `error`.

The API allows 120 calls a minute, 60 of them availability checks and 30 of them purchases.

## Development

```
npm ci
npm run lint
npm test
```

The tests run the built package against a small copy of the API kept in `test/standin.js`, so they need no key and buy nothing.

## Links

- API documentation: https://arabyhost.com/en/domain-reseller/docs/
- OpenAPI description: https://arabyhost.com/openapi/domain-reseller.json
- Domain reselling at ArabyHost: https://arabyhost.com/en/domain-reseller/
- Support: support@arabyhost.com

## License

MIT
