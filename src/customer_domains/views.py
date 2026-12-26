from django.http import HttpResponse, HttpResponseNotFound
from django.views.decorators.http import require_safe

from customer_domains.conf import domain_model


@require_safe
def caddy_ask(request):
    """Caddy asks here before it creates a certificate (`on_demand_tls { ask … }`): 200 for a connected domain, or 404."""
    if domain_model().objects.serving(request.GET.get("domain", "")):
        return HttpResponse(status=200)
    return HttpResponseNotFound("Unknown domain", content_type="text/plain")
