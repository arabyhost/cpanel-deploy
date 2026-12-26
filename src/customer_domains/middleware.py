from django.conf import settings
from django.http import HttpResponseNotFound
from django.http.request import split_domain_port

from customer_domains import conf
from customer_domains.names import is_under


class CustomerDomainMiddleware:
    """Whose site is this? Puts the row of your model into `request.customer_domain`, or answers 404.

    Your own names get None. Put it first in MIDDLEWARE: with ALLOWED_HOSTS = ["*"] it is what refuses unknown hosts.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        host = split_domain_port(request.get_host())[0].rstrip(".")
        request.customer_domain = None
        if not self.is_own(host):
            request.customer_domain = conf.domain_model().objects.serving(host)
            if request.customer_domain is None:
                return HttpResponseNotFound("Unknown domain", content_type="text/plain")
            if conf.option("URLCONF"):
                request.urlconf = conf.option("URLCONF")
        return self.get_response(request)

    @staticmethod
    def is_own(host):
        local = ("localhost", "127.0.0.1", "[::1]") if settings.DEBUG else ()
        return is_under(host, (*conf.names("OWN"), *local))
