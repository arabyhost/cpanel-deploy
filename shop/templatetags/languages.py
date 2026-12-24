from django import template
from django.conf import settings
from django.urls import translate_url

register = template.Library()


@register.simple_tag(takes_context=True)
def other_languages(context):
    """This page in every language, for the switcher and for search engines."""
    here = context["request"].build_absolute_uri()
    return [(code, name, translate_url(here, code)) for code, name in settings.LANGUAGES]
