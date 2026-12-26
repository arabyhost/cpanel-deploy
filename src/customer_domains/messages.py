"""One sentence for the customer: what is wrong, and what to do about it."""

from django.utils.translation import get_language_bidi, gettext
from django.utils.translation import gettext_noop as _

TEXTS = {
    "empty": _("Type a domain name."),
    "address": _("This is a server address. Type a domain name, such as shop.example.com."),
    "one_label": _("The name has no ending. Type it in full, such as shop.example.com."),
    "private": _("This name works only inside a private network."),
    "invalid": _("This is not a domain name. Use letters, digits and hyphens, such as shop.example.com."),
    "reserved": _("This name belongs to us. Type a domain of your own."),
    "not_registered": _("%(name)s is not registered, or its nameservers are not set yet."),
    "no_record": _("%(name)s has no record yet. Add the one below at your DNS provider."),
    "other_server": _("%(name)s leads to another server (%(found)s). Change its record to the one below."),
    "old_address_left": _("%(name)s leads to us and to another server at once (%(found)s). Delete the old record."),
    "old_ipv6_left": _(
        "%(name)s still has an old AAAA record (%(found)s), so part of the visitors reach the old server. Delete it."
    ),
    "behind_cloudflare": _(
        'Cloudflare answers for %(name)s and hides where it leads. If its record is yours, set it to "DNS only".'
    ),
    "proof_missing": _("Add the TXT record below, to show that %(name)s is yours."),
    "proof_differs": _("The TXT record of %(name)s holds another value. Copy the one below again."),
    "certificate_blocked": _(
        "The CAA records of %(name)s do not let us create its security certificate. Add the CAA record below."
    ),
}


def say(code, name="", found=()):
    # Latin names inside an Arabic or Hebrew sentence keep their own direction.
    part = (lambda text: f"\u2066{text}\u2069") if get_language_bidi() else str
    return gettext(TEXTS.get(code, TEXTS["invalid"])) % {"name": part(name), "found": part(", ".join(found[:3]))}
