"""A field that takes a domain the way people type it and keeps it the way servers compare it."""

from django import forms
from django.core.exceptions import ValidationError
from django.db import models

from customer_domains.conf import reserved
from customer_domains.messages import say
from customer_domains.names import BadName, clean_name, is_under, readable_name


def clean_or_refuse(value):
    try:
        name = clean_name(value)
    except BadName as error:
        raise ValidationError(say(error.code), code=error.code) from None
    if is_under(name, reserved()):
        # Nobody may connect "admin.example-saas.com" as "their" domain.
        raise ValidationError(say("reserved"), code="reserved")
    return name


class DomainFormField(forms.CharField):
    def __init__(self, **options):
        # A pasted address may be far longer than the name inside it.
        options["max_length"] = None
        super().__init__(**options)

    def to_python(self, value):
        value = super().to_python(value)
        return value if value in self.empty_values else clean_or_refuse(value)

    def prepare_value(self, value):
        return readable_name(value) if isinstance(value, str) else value

    def widget_attrs(self, widget):
        return {**super().widget_attrs(widget), "dir": "ltr", "autocapitalize": "off", "spellcheck": "false"}


class DomainField(models.CharField):
    def __init__(self, *args, **options):
        options.setdefault("max_length", 253)
        super().__init__(*args, **options)

    def to_python(self, value):
        value = super().to_python(value)
        return value if value in self.empty_values else clean_or_refuse(value)

    def get_prep_value(self, value):
        # So that filter(name="متجر.com") finds the row, and create(name="Shop.Example.com") keeps the plain form.
        value = super().get_prep_value(value)
        try:
            return clean_name(value) if value else value
        except BadName:
            return value

    def formfield(self, **options):
        return super().formfield(**{"form_class": DomainFormField, **options})
