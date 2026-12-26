from django.db import models

from customer_domains.models import CustomerDomain


class Shop(models.Model):
    title = models.CharField(max_length=80)

    def __str__(self):
        return self.title


class ShopDomain(CustomerDomain):
    shop = models.ForeignKey(Shop, on_delete=models.CASCADE)
