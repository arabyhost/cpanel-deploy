from django.contrib import admin

from customer_domains.admin import CustomerDomainAdmin
from tests.shop.models import ShopDomain

admin.site.register(ShopDomain, CustomerDomainAdmin)
