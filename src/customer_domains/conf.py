"""The CUSTOMER_DOMAINS setting, with its defaults."""

from datetime import timedelta

from django.apps import apps
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from customer_domains.dns import RESOLVERS

DEFAULTS = {
    "MODEL": None,  # "shops.ShopDomain"
    "TARGET": "",  # what a subdomain points to
    "ADDRESSES": (),  # for domains without a subdomain
    "OWN": (),  # your own names
    "URLCONF": None,  # other pages for the customers' domains
    "PROOF_LABEL": "_verify",
    "CERTIFICATE_AUTHORITY": (),  # "letsencrypt.org"
    "RELEASE_AFTER": timedelta(days=14),
    "CACHE_SECONDS": 30,
    "RESOLVERS": RESOLVERS,
    "TIMEOUT": 5,
}


def option(name):
    return getattr(settings, "CUSTOMER_DOMAINS", {}).get(name, DEFAULTS[name])


def names(name):
    """An option that takes one name or several."""
    value = option(name)
    return tuple(v.lower().rstrip(".") for v in ([value] if isinstance(value, str) else value) if v)


def reserved():
    return tuple(n for n in (*names("OWN"), *names("TARGET")) if n)


def domain_model():
    if not option("MODEL"):
        raise ImproperlyConfigured('CUSTOMER_DOMAINS["MODEL"] is missing. Write it like "shops.ShopDomain".')
    return apps.get_model(option("MODEL"))
