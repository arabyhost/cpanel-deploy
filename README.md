# ArabyHost domain reseller API for Node.js

[![Tests](https://github.com/arabyhost/domain-reseller-node/actions/workflows/tests.yml/badge.svg)](https://github.com/arabyhost/domain-reseller-node/actions/workflows/tests.yml)

Sell domain names from your own Node.js app. This is the official client of the [ArabyHost domain reseller API](https://arabyhost.com/en/domain-reseller/): check names, register, transfer and renew them, point them with nameservers or DNS records, and manage the owner, the lock and WHOIS privacy.

- No dependencies. Node.js 18 or newer, `import` or `require`, with TypeScript types.
- **A purchase is never made twice.** Every purchase carries your own invoice number. If the connection drops, the client sends it again and the API answers with the same order.
- Prices and balance in **Egyptian pounds or US dollars**. Prepaid balance, no monthly fee.
- Errors with a stable code, and messages in English or Arabic.

```bash
npm install @arabyhost/domain-reseller
```

## Get a key

1. Ask for reseller access on [arabyhost.com/en/domain-reseller](https://arabyhost.com/en/domain-reseller/). Requests are reviewed within one working day.
2. Create a key on the **Domain API** page of your panel. It starts with `ahdp_` and is shown once.
3. Hold the key to your server's IP address there, and keep it in an environment variable, never in code or in a browser.

## Check and register a name

```js
import { DomainReseller } from '@arabyhost/domain-reseller';

const reseller = new DomainReseller(process.env.ARABYHOST_DOMAIN_KEY);

const name = await reseller.check('example.com');

if (name.available) {
  console.log(name.price.register, name.price.currency);

  const placed = await reseller.register('example.com', {
    requestId: 'invoice-10452',
    contact: {
      name: 'Omar Said',
      email: 'omar@example.org',
      phone_cc: '+20',
      phone: '1001234567',
      address: '12 Tahrir St',
      city: 'Cairo',
      zip: '11511',
      country: 'EG',
    },
  });

  console.log(placed.order.status, placed.domain?.expires_at);
}
```

The contact is the owner of the name: your customer, not you.

`requestId` is your own number for this purchase. Send the same number again and you get the first order back, without a second charge. An order the registry has not answered yet comes back with the status `pending`: follow it with `reseller.order(id)`, and do not buy the name again meanwhile.

## Everything else

| Call | What it does |
| --- | --- |
| `account()` | Balance, price terms, daily limit |
| `prices(['com', 'net'])` | Your prices per year |
| `check(name)`, `checkMany(names)` | Availability and price, up to 50 names in a call |
| `register(name, { contact, requestId })` | More options: `years`, `nameservers` or `dns`, `privacy` |
| `transfer(name, { authCode, contact, requestId })` | Start a transfer in |
| `renew(name, { requestId, years })` | Names are never renewed by themselves |
| `domains(filters)`, `eachDomain(filters)`, `domain(name)` | One page, all of them, or one |
| `setNameservers(name, nameservers)` | 2 to 13 nameservers |
| `dns(name)`, `setDns(name, records, forward)` | A, AAAA, CNAME, MX and TXT records. `setDns` replaces the whole set |
| `addDnsRecord(name, record)`, `removeDnsRecord(name, id)` | One record, the others stay |
| `contact(name)`, `setContact(name, contact)` | The owner's details |
| `setPrivacy(name, enabled)`, `lock(name)`, `authCode(name)` | WHOIS privacy, transfer lock, transfer code (asking for it unlocks the name) |
| `orders(filters)`, `eachOrder(filters)`, `order(id)` | Your purchases |
| `defaults()`, `setDefaults(pointing)` | Where new names point by themselves |

```js
for await (const name of reseller.eachDomain({ status: 'active' })) {
  console.log(name.domain, name.expires_at);
}
```

Each call returns the `data` part of the answer described in the [API documentation](https://arabyhost.com/en/domain-reseller/docs/). `domains()` and `orders()` also return `meta` with the page numbers. There is an [OpenAPI file](https://arabyhost.com/openapi/domain-reseller.json) too.

## Errors

```js
import { DomainResellerError } from '@arabyhost/domain-reseller';

try {
  await reseller.renew('example.com', { requestId: 'invoice-10990' });
} catch (error) {
  if (error instanceof DomainResellerError && error.code === 'insufficient_balance') {
    console.log(error.details.price, error.details.balance);
  }
}
```

Decide by `error.code`, never by the message. `no_answer` means the API could not be reached: a purchase can be sent again safely with the same `requestId`. For messages in Arabic, pass `{ language: 'ar' }` as the second argument of `DomainReseller`.

## Other languages

[PHP and Laravel](https://github.com/arabyhost/domain-reseller-php), [Go](https://github.com/arabyhost/domain-reseller-go), [Python](https://github.com/arabyhost/domain-reseller-python). If you bill with WHMCS or FOSSBilling you do not need to write code: [WHMCS registrar module](https://github.com/arabyhost/whmcs-domain-registrar), [FOSSBilling registrar module](https://github.com/arabyhost/fossbilling-domain-registrar).

## Help

Questions about the API: [support@arabyhost.com](mailto:support@arabyhost.com). A security problem: the same address with the subject "Security", please not a public issue.

MIT license.
