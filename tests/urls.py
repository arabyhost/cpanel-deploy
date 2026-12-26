from django.contrib import admin
from django.http import HttpResponse
from django.urls import path

from customer_domains.views import caddy_ask

urlpatterns = [
    path("admin/", admin.site.urls),
    path("caddy/ask", caddy_ask),
    path("", lambda request: HttpResponse(f"our own site, {request.customer_domain}")),
]
