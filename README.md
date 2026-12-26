# Customer domains for Laravel

Your customers build a shop, a booking page or a blog on your Laravel site, and then ask to use `shop.example.com` instead of
an address that ends with your name. This package does that part:

- it cleans the name a customer typed (`https://Shop.Example.com/cart`, `متجر.com`),
- looks at the DNS and says in one sentence which record is missing or wrong, in English or Arabic,
- asks for a TXT record that proves the domain is theirs, so nobody can take a domain of another customer,
- tells [Caddy](https://caddyserver.com/docs/automatic-https#on-demand-tls) which certificates it may create,
- and finds the customer behind each request.

It works on your own server and needs no account or key anywhere. If your customers' domains go through Cloudflare for SaaS or
Laravel Forge, look at `a-khalid/cloudflare-saas-domains` or `plin-code/laravel-forge-domain` instead: they drive those
services. The whole subject, with or without a package:
[custom domains for SaaS, step by step](https://arabyhost.com/en/guides/custom-domains-for-saas/).

## Install

Laravel 12 or 13, PHP 8.2 or newer, with MySQL, PostgreSQL or SQLite.

```bash
composer require arabyhost/laravel-customer-domains
php artisan vendor:publish --tag=customer-domains-migrations
php artisan migrate
```

```dotenv
APP_URL=https://example-saas.com
# What a subdomain points to, with a CNAME record. It is a name of yours that leads to your server
CUSTOMER_DOMAINS_TARGET=customers.example-saas.com
# For a domain without a subdomain, which cannot hold a CNAME. Several are separated by commas
CUSTOMER_DOMAINS_ADDRESSES=203.0.113.10
```

Give the model that owns the domains, such as a shop, a team or a user, one line:

```php
use ArabyHost\CustomerDomains\HasCustomerDomains;

class Shop extends Model
{
    use HasCustomerDomains;
}
```

And look at the domains every few minutes, in `routes/console.php`:

```php
Schedule::command('customer-domains:check')->everyFiveMinutes()->withoutOverlapping();
```

It checks the domains that wait for their records, for 30 days, and looks at the connected ones once a day.

## Ask the customer for the domain

```php
use ArabyHost\CustomerDomains\Dns\DnsUnavailable;
use ArabyHost\CustomerDomains\Rules\Domain;

public function store(Request $request)
{
    $data = $request->validate(['domain' => ['required', new Domain()]]);
    $domain = $request->user()->shop->customerDomains()->firstOrCreate(['name' => $data['domain']]);

    try {
        $domain->checkDns();
    } catch (DnsUnavailable) {
        // No resolver answered, which says nothing about the domain. The command tries again.
    }

    return view('domain', ['domain' => $domain]);
}
```

The rule takes the name as people type it, puts the plain name into the validated data, and refuses your own names. Show what
is missing until the domain is connected:

```blade
<h1>{{ $domain->readable_name }}: {{ $domain->isConnected() ? 'connected' : 'waiting' }}</h1>

@foreach ($domain->messages() as $message)
    <p>{{ $message }}</p>
@endforeach

<table>
    @foreach ($domain->records ?? [] as $record)
        <tr>
            <td>{{ $record['type'] }}</td>
            <td>{{ $record['host'] }}</td>
            <td>{{ $record['value'] }}</td>
            <td>{{ $record['ok'] ? '✓' : '✗' }}</td>
        </tr>
    @endforeach
</table>
```

For a customer who has added the first record and not yet the second, the page says:

OUTPUT

`host` is what most DNS panels want in their "host" field: `@`, `shop`, `_verify.shop`. Without `CUSTOMER_DOMAINS_ADDRESSES` a
domain without a subdomain gets an `ALIAS` record, which only some DNS providers offer.

## What it finds

| `code` in `$domain->problems` | What happened |
| --- | --- |
| `not_registered` | nobody owns the domain, or it has no nameservers yet |
| `no_record` | the name has no record |
| `other_server` | the name leads elsewhere, with the addresses in `found` |
| `old_address_left` | the right address is there, and an old one next to it: some visitors reach the old server |
| `old_ipv6_left` | the A record is right, but a forgotten AAAA record still sends IPv6 visitors to the old server |
| `behind_cloudflare` | Cloudflare's proxy is on, so nobody outside can see where the name leads |
| `proof_missing`, `proof_differs` | the TXT record that proves ownership is missing, or holds another value |
| `certificate_blocked` | a CAA record, often on the parent domain, does not let your certificate authority issue |

`php artisan vendor:publish --tag=customer-domains-lang` copies the sentences, to change them or add a language.

## Serve the customer's site

```php
// routes/web.php
use ArabyHost\CustomerDomains\Http\AskController;
use ArabyHost\CustomerDomains\Http\OnCustomerDomain;

Route::get('/caddy/ask', AskController::class);

Route::domain('example-saas.com')->group(function () {
    Route::get('/', fn () => 'Our own site');
    // the login, the dashboard, the admin pages
});

Route::middleware(OnCustomerDomain::class)->group(function () {
    Route::get('/', fn (Request $request) => 'The site of ' . $request->customerDomain()->owner->name);
});
```

`OnCustomerDomain` lets a request through on a connected domain and answers 404 on every other host. Keep your own pages inside
`Route::domain()`: a route outside both groups answers on your customers' domains too.

The certificates, with Caddy:

```
{
	on_demand_tls {
		ask http://127.0.0.1:8000/caddy/ask
	}
}

example-saas.com {
	reverse_proxy 127.0.0.1:8000
}

https:// {
	tls {
		on_demand
	}
	reverse_proxy 127.0.0.1:8000
}
```

Caddy creates a certificate on the first visit, and only for a domain that is connected. Name your certificate authority in
`certificate_authority`, such as `letsencrypt.org`, and the check also finds CAA records that would refuse it.

## Who owns a domain, and until when

Several customers may type the same domain. The first one whose TXT record is found gets it, and the database holds a connected
name once. If another customer proves the same domain later, it moves to them: only the present owner of a domain can write its
records.

After that the TXT record may go. A connected domain that stops leading to you is served for 14 more days (`release_after`),
then released with a new proof. A row whose `name` is changed starts again from the beginning.

```php
use ArabyHost\CustomerDomains\Events\DomainConnected;
use ArabyHost\CustomerDomains\Events\DomainFailing;
use ArabyHost\CustomerDomains\Events\DomainReleased;

Event::listen(function (DomainFailing $event) {
    Mail::to($event->domain->owner)->send(new YourDomainStopped($event->domain));
});
```

`$domain->release()` lets go of a domain at once, and `CustomerDomain::serving('shop.example.com')` finds a connected one
outside a request.

## Other settings

`php artisan vendor:publish --tag=customer-domains-config` copies the file with all of them, each with its comment: your own
names (`own`, from `APP_URL`), your model, the label of the TXT record, the resolvers, and how long a host name is remembered
in your default cache.

The names your visitors open are never sent anywhere. Only `checkDns()` asks the DNS, over HTTPS: Cloudflare, and Google when
Cloudflare does not answer. In your own tests, `Http::fake()` stands in for both.

## Licence

MIT. Made by [ArabyHost](https://arabyhost.com/en/), an Arabic-first web host and domain seller in Cairo.
