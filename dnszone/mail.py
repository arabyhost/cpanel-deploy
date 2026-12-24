"""SPF (RFC 7208), DKIM (RFC 6376, 8301, 8463) and DMARC (RFC 9989), as far as the text alone can tell."""
import base64
import binascii
import ipaddress
import re

from .parser import ERROR, NOTE, WARNING

MOST_LOOKUPS = 10
ASKING = {"include", "a", "mx", "ptr", "exists", "redirect"}
TERM = re.compile(r"([+\-~?]?)(all|include|a|mx|ptr|ip4|ip6|exists)(?=[:/]|$)(.*)$", re.I)
MODIFIER = re.compile(r"([a-z][a-z0-9_.\-]*)=(.*)$", re.I)


# What cannot be inside a domain name: the next part of the record.
GLUED = re.compile(r":|[+\-~?]all$", re.I)


def is_spf(text):
    return re.match(r"v=spf1( |$)", text, re.I) is not None


def spf_lookups(text, others, seen=()):
    """How many DNS questions a receiver has to ask, at least. Follows what the same zone holds."""
    total = 0
    for term in text.split()[1:]:
        m, mod = TERM.match(term), MODIFIER.match(term)
        name = m[2].lower() if m else mod[1].lower() if mod else ""
        if name not in ASKING:
            continue
        total += 1
        target = (m[3][1:] if m else mod[2]).rstrip(".").lower()
        if name in ("include", "redirect") and target in others and target not in seen:
            total += spf_lookups(others[target], others, tuple(seen) + (target,))
    return total


def spf(text, name, others):
    """(level, message) for every fault of one SPF record."""
    terms = text.split()[1:]
    after, glued = None, False
    for term in terms:
        m, mod = TERM.match(term), MODIFIER.match(term)
        if not m and mod:
            if mod[1].lower() in ("redirect", "exp") and not mod[2]:
                yield ERROR, "“%s” names no domain." % term
            continue
        if not m:
            yield ERROR, "SPF does not know “%s”, so receivers reject the whole record." % term
            continue
        sign, word, value = m[1], m[2].lower(), m[3]
        if GLUED.search(value[1:]) and word[:2] != "ip" or word[:2] == "ip" and re.search("[g-z]", value, re.I):
            glued = True
            yield ERROR, "A space is missing in “%s”. DNS joins quoted pieces without one, so begin the second piece with a space." % term
            continue
        if after:
            yield WARNING, "Nothing after “%s” is read, so “%s” has no effect." % (after, term)
            continue
        if word == "all":
            after = term
            if sign in ("", "+"):
                yield ERROR, "“%s” lets every server in the world send mail as %s. End with ~all or -all." % (term, name)
            elif sign == "?":
                yield WARNING, "“?all” says nothing about other servers. End with ~all or -all."
        elif word in ("ip4", "ip6"):
            address = value[1:]
            try:
                net = ipaddress.ip_network(address, strict=False)
                if net.version != int(word[2]):
                    yield ERROR, "“%s” is an IPv%d address, write ip%d." % (address, net.version, net.version)
            except ValueError:
                yield ERROR, "“%s” is not an IPv%s address." % (address, word[2])
        elif word in ("include", "exists") and len(value) < 2:
            yield ERROR, "“%s” names no domain." % term
        elif word == "ptr":
            yield WARNING, "“ptr” is slow and unreliable, and the standard says not to use it."
    if not after and not glued and not any(t.lower().startswith("redirect=") for t in terms):
        yield WARNING, "The record does not say what to do with other servers. End with ~all or -all."
    count = spf_lookups(text, others, (name,))
    if count > MOST_LOOKUPS:
        yield ERROR, "Receivers stop after %d DNS lookups and reject the record. This one needs at least %d." % (MOST_LOOKUPS, count)


def tags(text):
    """The tag=value pairs of DKIM and DMARC, in order. A part without = comes back with None."""
    out = []
    for part in text.split(";"):
        if part.strip():
            tag, eq, value = part.partition("=")
            out.append((tag.strip(), value.strip() if eq else None))
    return out


POLICIES = ("none", "quarantine", "reject")
DMARC_VALUES = {
    "p": POLICIES,
    "sp": POLICIES,
    "np": POLICIES,
    "adkim": ("r", "s"),
    "aspf": ("r", "s"),
    "t": ("y", "n"),
    "psd": ("y", "n", "u"),
}
DMARC_GONE = {
    "pct": "The 2026 standard removed “pct”, so the policy applies to all mail. Write t=y while you are testing.",
    "rf": "The 2026 standard removed “rf”, so it has no effect.",
    "ri": "The 2026 standard removed “ri”, so it has no effect.",
}


def is_dmarc(text):
    return re.match(r"\s*v\s*=\s*dmarc1\b", text, re.I) is not None


def dmarc(text, name, zone):
    pairs = tags(text)
    if not pairs or pairs[0] != ("v", "DMARC1"):
        yield ERROR, "A DMARC record has to begin with v=DMARC1, in exactly these letters. Receivers ignore this one."
        return
    seen = set()
    for tag, value in pairs[1:]:
        key = tag.lower()
        if value is None:
            yield ERROR, "“%s” has no value. A semicolon may be missing or misplaced." % tag
            continue
        if key in seen:
            yield ERROR, "“%s” is there twice." % tag
        seen.add(key)
        if key == "pct" and value == "100":
            yield WARNING, "The 2026 standard removed “pct”, and 100 was the normal case anyway. Leave it out."
        elif key in DMARC_GONE:
            yield WARNING, DMARC_GONE[key]
        elif key in DMARC_VALUES:
            if value.lower() not in DMARC_VALUES[key]:
                yield ERROR, "“%s=%s” is not allowed. It can be %s." % (tag, value, " or ".join(DMARC_VALUES[key]))
        elif key == "fo":
            if not value or any(x.strip().lower() not in ("0", "1", "d", "s") for x in value.split(":")):
                yield ERROR, "“fo” can hold 0, 1, d and s, with colons between them."
        elif key in ("rua", "ruf"):
            for uri in (u.strip() for u in value.split(",")):
                m = re.match(r"mailto:[^@\s]+@([^@\s!]+)(!\d+[kmgt]?)?$", uri, re.I)
                if not m:
                    yield ERROR, "Write the address in “%s” as mailto:reports@example.com, not as “%s”." % (tag, uri)
                    continue
                domain = m[1].rstrip(".").lower()
                base = name[len("_dmarc.") :] if name.startswith("_dmarc.") else name
                if zone and domain != zone and not domain.endswith("." + zone) and not zone.endswith("." + domain):
                    yield NOTE, "The reports go to another domain. It has to allow that with a TXT record “v=DMARC1;” at %s._report._dmarc.%s." % (base, domain)
        else:
            yield WARNING, "DMARC does not know “%s”, so receivers ignore it." % tag
    if "p" not in seen:
        yield WARNING, "There is no “p”, so receivers treat the policy as none."


def _der(data, at):
    """Reads one DER element: its content's start and end."""
    size, at = data[at + 1], at + 2
    if size & 128:
        count = size & 127
        size, at = int.from_bytes(data[at : at + count], "big"), at + count
    return at, at + size


def rsa_bits(key):
    """The length of an RSA key, from SubjectPublicKeyInfo or from the bare key. None if it is neither."""
    try:
        at, _ = _der(key, 0)
        if key[at] == 0x30:
            _, end = _der(key, at)
            if key[end] != 0x03:
                return None
            bits, _ = _der(key, end)
            at, _ = _der(key, bits + 1)
        if key[at] != 0x02:
            return None
        start, end = _der(key, at)
        if end > len(key):
            return None
        return int.from_bytes(key[start:end], "big").bit_length()
    except IndexError:
        return None


def dkim(text):
    pairs = {tag.lower(): value for tag, value in tags(text)}
    if pairs.get("v", "DKIM1") != "DKIM1":
        yield ERROR, "“v” has to be DKIM1."
    if pairs.get("p") is None:
        yield ERROR, "The key is missing: a DKIM record needs “p”."
        return
    if not pairs["p"]:
        yield NOTE, "An empty “p” means that this key was withdrawn, and mail signed with it fails."
        return
    try:
        key = base64.b64decode(re.sub(r"\s", "", pairs["p"]), validate=True)
    except (binascii.Error, ValueError):
        yield ERROR, "The key in “p” is damaged. Copy it again, from its first to its last character."
        return
    kind = (pairs.get("k") or "rsa").lower()
    if kind == "ed25519":
        if len(key) != 32:
            yield ERROR, "An ed25519 key has 32 bytes, this one has %d." % len(key)
    elif kind == "rsa":
        bits = rsa_bits(key)
        if not bits:
            yield ERROR, "The key in “p” is not complete. Copy it again, from its first to its last character."
        elif bits < 1024:
            yield ERROR, "A key of %d bits is too short, and receivers ignore it. Make a new one with 2048." % bits
        elif bits < 2048:
            yield WARNING, "A key of %d bits is weak today. Make a new one with 2048." % bits
    else:
        yield ERROR, "“k=%s” is not a kind of DKIM key. It can be rsa or ed25519." % pairs["k"]
