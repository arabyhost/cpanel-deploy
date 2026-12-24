from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render

from .forms import OrderForm
from .models import Product


def home(request):
    return render(request, "shop/home.html", {"products": Product.objects.all(), "count": Product.objects.count()})


def product(request, slug):
    return render(request, "shop/product.html", {"product": get_object_or_404(Product, slug=slug)})


def order(request):
    form = OrderForm(request.POST or None)
    if form.is_valid():
        return JsonResponse(form.cleaned_data)
    return render(request, "shop/order.html", {"form": form})
