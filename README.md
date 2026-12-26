# django-customer-domains

Your customers build a shop, a booking page or a blog on your Django site, and then ask to use `shop.example.com` instead of an
address that ends with your name. This package does that part:

- it cleans the name a customer typed (`https://Shop.Example.com/cart`, `متجر.com`),
- looks at the DNS and says in one sentence which record is missing or wrong, in English or Arabic,
- asks for a TXT record that proves the domain is theirs, so nobody can take a domain of another customer,
- tells [Caddy](https://caddyserver.com/docs/automatic-https#on-demand-tls) which certificates it may create,
- and finds the customer behind each request.

It has no dependency besides Django, and needs no account or key. The whole subject, with or without this package:
[custom domains for SaaS, step by step](https://arabyhost.com/en/guides/custom-domains-for-saas/).

## Install

Django 5.2 to 6.1, Python 3.10 or newer, with PostgreSQL or SQLite. MySQL and MariaDB work without the database's own
guarantee that a domain is connected once, because they have no conditional constraints.

```
pip install django-customer-domains
```

Write your own model. It holds the domain, and whom it belongs to:

```python
# shops/models.py
from customer_domains.models import CustomerDomain

class ShopDomain(CustomerDomain):
    shop = models.ForeignKey(Shop, on_delete=models.CASCADE)
```

If your model has a `Meta` of its own, write `class Meta(CustomerDomain.Meta):` to keep the constraint in it.

```python
# settings.py
INSTALLED_APPS = [
    # ...
    "customer_domains",
]
MIDDLEWARE = [
    "customer_domains.middleware.CustomerDomainMiddleware",  # the first one
    # ...
]
ALLOWED_HOSTS = ["*"]  # the middleware refuses unknown hosts instead

CUSTOMER_DOMAINS = {
    "MODEL": "shops.ShopDomain",
    "OWN": ["example-saas.com"],              # your own names, with everything under them
    "TARGET": "customers.example-saas.com",   # what a subdomain points to
    "ADDRESSES": ["203.0.113.10"],            # for domains without a subdomain
}
```

Then `makemigrations`, `migrate`, and a cron job every few minutes:

```
*/5 * * * * python manage.py check_customer_domains
```

It checks the domains that wait for their records, for 30 days, and looks at the connected ones once a day. `manage.py check`
names a missing or misspelled setting.

## Ask the customer for the domain

The field takes the name as people type it. A model form is enough:

```python
def connect(request):
    form = DomainForm(request.POST or None)  # a ModelForm with fields = ["name"]
    if form.is_valid():
        form.instance.shop = request.user.shop
        domain = form.save()
        domain.check_dns()
        return redirect("domain", domain.pk)
    return render(request, "connect.html", {"form": form})
```

Show what is missing until it is connected:

```html
{% if domain.is_connected %}<p>{{ domain }} is connected.</p>{% endif %}
{% for message in domain.messages %}<p>{{ message }}</p>{% endfor %}
<table>
  {% for record in domain.records %}
    <tr><td>{{ record.type }}</td><td>{{ record.host }}</td><td>{{ record.value }}</td><td>{{ record.ok|yesno:"✓,✗" }}</td></tr>
  {% endfor %}
</table>
```

`record.host` is what most DNS panels want in their "host" field: `@`, `shop`, `_verify.shop`. A domain without a subdomain
cannot hold a CNAME, so it gets your `ADDRESSES`. Without them it gets an `ALIAS`, which only some DNS providers offer.

`check_dns()` asks the DNS over HTTPS and takes a second or less. It raises `customer_domains.dns.DNSUnavailable` when nobody
answered, which says nothing about the domain.

A row whose name changes starts again: it is no longer connected and gets a new proof. The old name stops being served at once.

## What it finds

| `code` in `domain.problems` | What happened |
| --- | --- |
| `not_registered` | nobody owns the domain, or it has no nameservers yet |
| `no_record` | the name has no record |
| `other_server` | the name leads elsewhere, with the addresses in `found` |
| `old_address_left` | the right address is there, and an old one next to it: some visitors reach the old server |
| `old_ipv6_left` | the A record is right, but a forgotten AAAA record still sends IPv6 visitors to the old server |
| `behind_cloudflare` | Cloudflare's proxy is on, so nobody outside can see where the name leads |
| `proof_missing`, `proof_differs` | the TXT record that proves ownership is missing, or holds another value |
| `certificate_blocked` | a CAA record, often on the parent domain, does not let your certificate authority issue |

## Serve the customer's site

On a customer's domain, `request.customer_domain` is your row. On your own names it is `None`. Unknown hosts get a 404.

```python
def home(request):
    if request.customer_domain:
        return render(request, "shop.html", {"shop": request.customer_domain.shop})
    return render(request, "our_home.html")
```

With `"URLCONF": "shops.customer_urls"` the customers' domains get their own set of pages, and your admin stays on your own name.

Certificates with Caddy:

```python
path("caddy/ask", customer_domains.views.caddy_ask)
```

```
{
  on_demand_tls {
    ask http://localhost:8000/caddy/ask
  }
}
```

Caddy asks under the name `localhost`, so add it to `OWN`. Set `"CERTIFICATE_AUTHORITY": "letsencrypt.org"`, and the check also
finds CAA records that would refuse it.

Behind a proxy of your own that sends the name in `X-Forwarded-Host`, set Django's `USE_X_FORWARDED_HOST`, and only then.

## Who owns a domain, and until when

Several customers may type the same domain. The first one whose TXT record is found gets it. If another customer proves the same
domain later, it moves to them: only the present owner of a domain can write its records.

After that the TXT record may go. A connected domain that stops leading to you is served for 14 more days (`RELEASE_AFTER`), then
released with a new proof.

```python
from customer_domains.signals import domain_connected, domain_failing, domain_released
```

Each is sent with `domain`, a good place for an email to the customer. `domain.release()` lets go of a domain at once.

## In the admin

```python
from customer_domains.admin import CustomerDomainAdmin

admin.site.register(ShopDomain, CustomerDomainAdmin)
```

It lists the domains with what each one lacks, and has an action that checks the chosen ones now.

## Other options

| | |
| --- | --- |
| `PROOF_LABEL` | the name in front of the TXT record, `_verify` |
| `RELEASE_AFTER` | a `timedelta`, 14 days |
| `CACHE_SECONDS` | how long a host name is remembered, 30. It uses your default cache |
| `RESOLVERS`, `TIMEOUT` | Cloudflare, then Google; 5 seconds |

The names your visitors open are never sent anywhere. Only `check_dns()` asks the DNS.

To look at one domain by hand: [ArabyHost's DNS lookup](https://arabyhost.com/en/tools/dns-lookup/).

## Licence

MIT. Made by [ArabyHost](https://arabyhost.com/en/), an Arabic-first web host and domain seller in Cairo.
