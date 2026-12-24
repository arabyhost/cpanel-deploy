from django.urls import path

from . import views

urlpatterns = [
    path("", views.home, name="home"),
    path("products/<str:slug>/", views.product, name="product"),
    path("order/", views.order, name="order"),
]
