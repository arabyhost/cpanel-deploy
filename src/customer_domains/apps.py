from django.apps import AppConfig
from django.utils.translation import gettext_lazy as _


class CustomerDomainsConfig(AppConfig):
    name = "customer_domains"
    verbose_name = _("Customer domains")

    def ready(self):
        from customer_domains import checks  # noqa: F401
