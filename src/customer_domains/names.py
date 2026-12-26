"""A domain name as people type it, brought to the one form a server compares."""

import re

# Names no customer can own on the public internet (RFC 2606, RFC 6761, RFC 6762, ICANN 2024).
PRIVATE = re.compile(r"\.(alt|example|internal|invalid|local|localhost|onion|test)$")
INVISIBLE = re.compile("[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]")
LABEL = re.compile(r"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")


class BadName(ValueError):
    """`code` says why: empty, address, one_label, private or invalid."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


def _readable_label(label):
    if not label.startswith("xn--"):
        return label
    try:
        return label.encode("ascii").decode("idna")
    except UnicodeError:
        return label


def readable_name(name):
    """The name as its owner reads it: "xn--mgbh0fb.com" becomes "مثال.com"."""
    return ".".join(_readable_label(label) for label in name.split("."))


def clean_name(text):
    """Accepts what customers paste, such as "https://Shop.Example.com/cart" or "متجر.com.", and returns the plain name."""
    text = INVISIBLE.sub("", str(text or "")).strip()
    if not text:
        raise BadName("empty")
    text = re.sub(r"^[a-z][a-z0-9+.-]*://", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^[^/?#@]*@", "", text)
    text = re.split(r"[/?#]", text)[0]
    if text.startswith("["):
        raise BadName("address")
    text = re.sub(r":\d+$", "", text)
    if re.fullmatch(r"[\d.]+", text):
        raise BadName("address")
    try:
        name = text.encode("idna").decode("ascii").lower().rstrip(".")
    except UnicodeError:
        raise BadName("invalid") from None
    if not name:
        raise BadName("empty")
    if "." not in name:
        raise BadName("one_label")
    if PRIVATE.search(name):
        raise BadName("private")
    labels = name.split(".")
    if len(name) > 253 or labels[-1].isdigit() or not all(LABEL.fullmatch(label) for label in labels):
        raise BadName("invalid")
    return name


def is_under(name, parents):
    """Whether the name is one of `parents` or a subdomain of one."""
    return any(name == parent or name.endswith("." + parent) for parent in parents)
