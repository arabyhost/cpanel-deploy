from django.db import models

from customer_domains.models import CustomerDomain


class Shop(models.Model):
    title = models.CharField(max_length=80)


class ShopDomain(CustomerDomain):
    shop = models.ForeignKey(Shop, on_delete=models.CASCADE)
