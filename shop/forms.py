from django import forms
from django.utils.translation import gettext_lazy as _

DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


class PhoneField(forms.CharField):
    def to_python(self, value):
        return super().to_python(value).translate(DIGITS)


class OrderForm(forms.Form):
    phone = PhoneField(label=_("Phone"), widget=forms.TextInput(attrs={"inputmode": "tel", "dir": "ltr"}))
    count = forms.IntegerField(label=_("Quantity"), min_value=1, widget=forms.TextInput(attrs={"inputmode": "numeric"}))
