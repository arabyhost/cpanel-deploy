# ArabyHost domain reseller API for Python

[![Tests](https://github.com/arabyhost/domain-reseller-python/actions/workflows/tests.yml/badge.svg)](https://github.com/arabyhost/domain-reseller-python/actions/workflows/tests.yml)

Sell domain names from your own Python app. This is the official client of the [ArabyHost domain reseller API](https://arabyhost.com/en/domain-reseller/): check names, register, transfer and renew them, point them with nameservers or DNS records, and manage the owner, the lock and WHOIS privacy.

- No dependencies. Python 3.10 or newer, with type hints.
- **A purchase is never made twice.** Every purchase carries your own invoice number. If the connection drops, the client sends it again and the API answers with the same order.
- Prices and balance in **Egyptian pounds or US dollars**. Prepaid balance, no monthly fee.
- Errors as one exception with a stable code, and messages in English or Arabic.

```bash
pip install arabyhost
```

## Get a key

1. Ask for reseller access on [arabyhost.com/en/domain-reseller](https://arabyhost.com/en/domain-reseller/). Requests are reviewed within one working day.
2. Create a key on the **Domain API** page of your panel. It starts with `ahdp_` and is shown once.
3. Hold the key to your server's IP address there, and keep it in an environment variable, never in code or in a browser.

## Check and register a name

```python
import os

from arabyhost import DomainReseller

reseller = DomainReseller(os.environ["ARABYHOST_DOMAIN_KEY"])

name = reseller.check("example.com")

if name["available"]:
    print(name["price"]["register"], name["price"]["currency"])

    placed = reseller.register(
        "example.com",
        request_id="invoice-10452",
        contact={
            "name": "Omar Said",
            "email": "omar@example.org",
            "phone_cc": "+20",
            "phone": "1001234567",
            "address": "12 Tahrir St",
            "city": "Cairo",
            "zip": "11511",
            "country": "EG",
        },
    )

    print(placed["order"]["status"], placed["balance"])
```

The contact is the owner of the name: your customer, not you.

`request_id` is your own number for this purchase. Send the same number again and you get the first order back, without a second charge. An order the registry has not answered yet comes back with the status `pending`: follow it with `reseller.order(id)`, and do not buy the name again meanwhile.

## Everything else

| Call | What it does |
| --- | --- |
| `account()` | Balance, price terms, daily limit |
| `prices(["com", "net"])` | Your prices per year |
| `check(name)`, `check_many(names)` | Availability and price, up to 50 names in a call |
| `register(name, contact=, request_id=)` | More options: `years`, `nameservers` or `dns`, `privacy` |
| `transfer(name, auth_code=, contact=, request_id=)` | Start a transfer in |
| `renew(name, request_id=, years=)` | Names are never renewed by themselves |
| `domains(**filters)`, `each_domain(**filters)`, `domain(name)` | One page, all of them, or one |
| `set_nameservers(name, nameservers)` | 2 to 13 nameservers |
| `dns(name)`, `set_dns(name, records, forward)` | A, AAAA, CNAME, MX and TXT records. `set_dns` replaces the whole set |
| `add_dns_record(name, record)`, `remove_dns_record(name, id)` | One record, the others stay |
| `contact(name)`, `set_contact(name, contact)` | The owner's details |
| `set_privacy(name, enabled)`, `lock(name)`, `auth_code(name)` | WHOIS privacy, transfer lock, transfer code (asking for it unlocks the name) |
| `orders(**filters)`, `each_order(**filters)`, `order(id)` | Your purchases |
| `defaults()`, `set_defaults(pointing)` | Where new names point by themselves |

```python
for name in reseller.each_domain(status="active"):
    print(name["domain"], name["expires_at"])
```

Each call returns the `data` part of the answer described in the [API documentation](https://arabyhost.com/en/domain-reseller/docs/). `domains()` and `orders()` also return `meta` with the page numbers. There is an [OpenAPI file](https://arabyhost.com/openapi/domain-reseller.json) too.

## Errors

```python
from arabyhost import DomainResellerError

try:
    reseller.renew("example.com", request_id="invoice-10990")
except DomainResellerError as error:
    if error.code == "insufficient_balance":
        print(error.details["price"], error.details["balance"])
```

Decide by `error.code`, never by the message. `no_answer` means the API could not be reached: a purchase can be sent again safely with the same `request_id`. For messages in Arabic, create the client with `language="ar"`.

## Other languages

[PHP and Laravel](https://github.com/arabyhost/domain-reseller-php), [Go](https://github.com/arabyhost/domain-reseller-go), [Node.js](https://github.com/arabyhost/domain-reseller-node). If you bill with WHMCS or FOSSBilling you do not need to write code: [WHMCS registrar module](https://github.com/arabyhost/whmcs-domain-registrar), [FOSSBilling registrar module](https://github.com/arabyhost/fossbilling-domain-registrar).

## Help

Questions about the API: [support@arabyhost.com](mailto:support@arabyhost.com). A security problem: the same address with the subject "Security", please not a public issue.

MIT license.
