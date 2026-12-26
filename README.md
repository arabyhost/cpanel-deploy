# Domain tools for Yii 2

Your users type a domain into a form: for their shop, their booking page, the site you look after. This extension has the
three parts that come after that:

- a **validator** that takes the domain as people type it and leaves the plain name in the model,
- a **validator** that asks the DNS whether the domain points to your application, and names the missing record,
- a **console command** that lists when the domains of your application expire, read from their registries.

There is no account and no key, and nothing is sent to us.

```bash
composer require arabyhost/yii2-domain-tools
```

It needs PHP 8.2 and Yii 2.0.45 or newer.

## In a model

```php
use ArabyHost\Yii2\Domains\DomainValidator;
use ArabyHost\Yii2\Domains\PointsHereValidator;

public function rules(): array
{
    return [
        ['domain', 'required'],
        ['domain', DomainValidator::class, 'reserved' => ['example-saas.com']],
        ['domain', PointsHereValidator::class,
            'target' => 'customers.example-saas.com', // what a subdomain points to
            'addresses' => ['203.0.113.10'],          // for a domain without a subdomain
        ],
    ];
}
```

## What people type

| Typed | In the model, or the error |
| --- | --- |
| `https://Shop.Example.com/cart` | `shop.example.com` |
| `متجر.com` | `xn--pgbep1f.com`, the form that the DNS and web servers use |
| `192.0.2.1` | This is a server address. Type a domain name, such as shop.example.com. |
| `shop` | The name has no ending. Type it in full, such as shop.example.com. |
| `printer.local` | This name works only inside a private network. |
| `my shop.com` | This is not a domain name. Use letters, digits and hyphens, such as shop.example.com. |
| `admin.example-saas.com` | This name belongs to us. Type a domain of your own. |

Names in Arabic, Persian, German and every other script are accepted. Show them as their owner reads them:

```php
echo DomainName::readable($shop->domain); // متجر.com
```

Each sentence is a property, so you can write your own (`message`, `address`, `oneWord`, `private`, `own`). They come in
English and Arabic. Another language is a message file for the category `arabyhost/domains`. With `'replace' => false` the
model keeps what was typed.

`kdn/yii2-domain-validator` does a different job: it says whether a text is a valid domain name or address, and leaves the
text as it is.

## Whether the domain points here

`PointsHereValidator` compares the domain's addresses with yours, and tells the person what to change:

> shop.example.com has no address yet. Add this record at your DNS provider: shop CNAME customers.example-saas.com

> shop.example.com leads to another server (198.51.100.7). Change its record to: shop CNAME customers.example-saas.com

> example.com leads to us and to another server at once (198.51.100.7). Delete the old record.

- A subdomain gets a `CNAME` to `target`. A domain without one cannot hold a CNAME, so it gets `A` and `AAAA` records with
  your `addresses`, or an `ALIAS` when you gave none.
- A forgotten `AAAA` record counts as another server: it keeps sending part of the visitors, and the certificate authority,
  to the old one.
- Behind Cloudflare's proxy a domain shows Cloudflare's addresses, so it is not accepted until its record is "DNS only".
- The server's own resolver is asked. It may remember an old answer for as long as the record's TTL says.
- When the DNS does not answer, the person is asked to try again. The domain is never accepted unchecked.

To show the record before anybody makes a mistake:

```php
$destination = new Destination('customers.example-saas.com', ['203.0.113.10']);
$destination->records('shop.example.com');
// [['type' => 'CNAME', 'host' => 'shop', 'value' => 'customers.example-saas.com']]
```

This validator does not prove that the domain belongs to the person who typed it. If two customers could type the same
domain, ask for a TXT record as well. The whole subject, with the certificates:
[custom domains for SaaS, step by step](https://arabyhost.com/en/guides/custom-domains-for-saas/).

## When the domains expire

```php
// config/console.php
'controllerMap' => [
    'domain-expiry' => [
        'class' => \ArabyHost\Yii2\Domains\ExpiryController::class,
        'domains' => fn () => Shop::find()->select('domain')->column(),
    ],
],
```

```
$ php yii domain-expiry
OUTPUT
```

`--soon` prints only the domains that expire within 30 days (`--days=60` changes that), and nothing when there are none. A
cron job then writes an email only when there is something to do. The exit code is 1 when a domain is close to its date.

```
MAILTO=you@example.com
0 7 * * * php /path/to/yii domain-expiry --soon
```

The dates come over [RDAP](https://about.rdap.org/), the public service that replaced WHOIS. IANA's list says which registry
answers for each ending, and that registry is asked directly: it gets the name of the domain and nothing else. The list is
kept in your `cache` component for a day, a date far away for a week, and a close one for six hours. Many countries'
registries publish no date, and the list says so.

Registries of `.com`, `.net` and some others add a year on the day a domain expires, before the owner has paid. A date that
jumped by a year is no proof of payment.

## Tests

`vendor/bin/phpunit` uses a DNS and a registry of its own. `vendor/bin/phpunit --group network` asks the real ones. In your
own tests, put any class that implements `Dns` into the validator's `dns` property.

## Licence

MIT. Made by [ArabyHost](https://arabyhost.com/en/), a web host and domain seller in Cairo.
