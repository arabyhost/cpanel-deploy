from django.conf import settings
from django.core.checks import Error, Warning, register

from customer_domains import conf

MIDDLEWARE = "customer_domains.middleware.CustomerDomainMiddleware"


@register()
def check_settings(app_configs, **options):
    found = []
    unknown = sorted(set(getattr(settings, "CUSTOMER_DOMAINS", {})) - set(conf.DEFAULTS))
    if unknown:
        found.append(Error(f"CUSTOMER_DOMAINS has unknown options: {', '.join(unknown)}.", id="customer_domains.E001"))
    if not conf.option("MODEL"):
        text = 'CUSTOMER_DOMAINS["MODEL"] is missing, such as "shops.ShopDomain".'
        found.append(Error(text, id="customer_domains.E002"))
    if not conf.names("TARGET") and not conf.option("ADDRESSES"):
        found.append(Error("CUSTOMER_DOMAINS needs a TARGET, ADDRESSES, or both.", id="customer_domains.E003"))
    if MIDDLEWARE in settings.MIDDLEWARE:
        if settings.MIDDLEWARE[0] != MIDDLEWARE:
            text = f"{MIDDLEWARE} is not the first in MIDDLEWARE."
            hint = "Another middleware may use the host name before it was found to be one of yours."
            found.append(Warning(text, hint=hint, id="customer_domains.W001"))
        if not conf.names("OWN"):
            hint = "Without it, your own site answers 404."
            found.append(Error('CUSTOMER_DOMAINS["OWN"] is empty.', hint=hint, id="customer_domains.E004"))
        if "*" not in settings.ALLOWED_HOSTS:
            text = 'ALLOWED_HOSTS has no "*", so the domains of customers are refused.'
            hint = "The middleware refuses unknown hosts instead."
            found.append(Warning(text, hint=hint, id="customer_domains.W002"))
    elif "*" in settings.ALLOWED_HOSTS and not settings.DEBUG:
        found.append(Warning(f'ALLOWED_HOSTS is "*" without {MIDDLEWARE}.', id="customer_domains.W003"))
    return found
