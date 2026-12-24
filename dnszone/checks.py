"""What will not work, or not as it was meant."""
import ipaddress
import re
from collections import OrderedDict

from . import mail
from .parser import ERROR, NOTE, UNKNOWN, WARNING, Fix, absolute, parse, problem, unescape

# The place of the name in the data of a record.
TARGET = {"CNAME": 0, "DNAME": 0, "NS": 0, "PTR": 0, "MX": 1, "SRV": 3, "ALIAS": 0, "ANAME": 0}
# May stand beside a CNAME.
WITH_CNAME = {"RRSIG", "NSEC", "NSEC3", "SIG", "KEY"}
ENDINGS = set(
    """com net org info biz io co dev app cloud online store shop site tech xyz me tv
    ae au bh br ca ch cn de dz eg es eu fr in iq it jo jp kw lb ly ma nl om pl ps qa ru sa sd se sy tn tr uk us ye""".split()
)
INSIDE = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7", "fe80::/10")]
CAA_TAGS = {"issue", "issuewild", "issuemail", "issuevmc", "iodef", "contactemail", "contactphone"}


def is_ip(text):
    try:
        ipaddress.ip_address(text.strip("[]"))
        return True
    except ValueError:
        return False


def txt(record):
    """The text of a TXT record as DNS joins it."""
    return "".join(unescape(t.text) for t in record.data)


def quote(text):
    return '"%s"' % text.replace("\\", "\\\\").replace('"', '\\"')


def pieces(text, size=255):
    """Splits a text at 255 bytes without cutting a character in two."""
    out, part = [], ""
    for c in text:
        if len((part + c).encode("utf-8")) > size:
            out.append(part)
            part = ""
        part += c
    return out + [part]


def _name(token, zone, found, what="name"):
    """Faults that a name can have anywhere. True when it is good enough to go on."""
    text = token.text
    if re.match(r"[a-z]+://", text, re.I) or "/" in text and what == "target":
        found.append(problem(token, "DNS holds names, not web addresses. Leave out “http://” and everything after the name."))
        return False
    if not text.isascii():
        try:
            ascii_name = text.encode("idna").decode()
            found.append(problem(token, "DNS holds ASCII only. Write %s." % ascii_name, ERROR, Fix("Write it", token.start, token.end, text, ascii_name)))
        except UnicodeError:
            found.append(problem(token, "DNS holds ASCII only, and this name has no ASCII form."))
        return False
    full = absolute(text, zone)
    if len(full) > 253 or any(len(label) > 63 for label in full.split(".")):
        found.append(problem(token, "The name is too long: 63 characters between two dots, 253 together."))
        return False
    return True


def _dot(token, zone, found, target):
    """The dot at the end that is so easy to forget. True when it seems to be missing."""
    text = token.text
    if token.quoted or text.endswith(".") or "." not in text:
        return False
    fix = Fix("Add the dot", token.start, token.end, text, text + ".")
    low = text.lower()
    if zone != UNKNOWN and (low == zone or low.endswith("." + zone)):
        found.append(problem(token, "The dot at the end is missing, so DNS reads %s.%s." % (low, zone), ERROR, fix))
        return True
    if target and low.rsplit(".", 1)[1] in ENDINGS:
        inside = "" if zone == UNKNOWN else " and reads %s.%s" % (low, zone)
        found.append(problem(token, "Without a dot at the end DNS takes this for a name inside the zone%s." % inside, WARNING, fix))
        return True
    return False


def _text(record, found):
    loose = [t for t in record.data if not t.quoted]
    whole = Fix("Put it in quotes", record.data[0].start, record.data[-1].end, None, quote(" ".join(unescape(t.text) for t in record.data)))
    if loose and record.comment and re.match(r";\s*[\w\-]+\s*=", record.comment.text):
        kept = record.data[-1]
        value = " ".join(unescape(t.text) for t in record.data) + record.comment.text.rstrip()
        fix = Fix("Put it in quotes", record.data[0].start, record.comment.end, None, quote(value))
        found.append(problem(record.comment, "Without quotation marks a semicolon starts a comment. DNS sees nothing after “%s”." % kept.text, ERROR, fix))
        return False
    if loose and len(record.data) > 1:
        found.append(problem(record.data[0]._replace(end=record.data[-1].end), "The text needs quotation marks. Without them DNS joins the words without the spaces.", ERROR, whole))
        return False
    for t in record.data:
        size = len(unescape(t.text).encode("utf-8"))
        if size > 255:
            parts = " ".join(quote(p) for p in pieces(unescape(t.text)))
            found.append(problem(t, "One quoted text can hold 255 bytes and this has %d. Split it into several." % size, ERROR, Fix("Split it", t.start, t.end, None, parts)))
            return False
    return True


def _soa(record, found):
    if len(record.data) != 7:
        found.append(problem(record.kind, "An SOA record has 7 values, this one has %d." % len(record.data)))
        return
    if "@" in record.data[1].text:
        found.append(problem(record.data[1], "Write the address with a dot instead of the @, like admin.example.com."))


def _shape(record, zone, found):
    """The values that a record of this type needs."""
    data, kind = record.data, record.type
    if kind in ("A", "AAAA"):
        version = 4 if kind == "A" else 6
        if len(data) > 1:
            found.append(problem(data[1], "One record holds one address. Give each its own line."))
        try:
            address = ipaddress.ip_address(data[0].text)
        except ValueError:
            message = "“%s” is not an IPv%d address." % (data[0].text, version)
            if re.search("[a-z]", data[0].text, re.I) and ":" not in data[0].text:
                message += " A name belongs in a CNAME record."
            found.append(problem(data[0], message))
            return
        if address.version != version:
            found.append(problem(data[0], "An IPv%d address belongs in %s record." % (address.version, "an A" if address.version == 4 else "an AAAA")))
        elif any(address in net for net in INSIDE):
            found.append(problem(data[0], "This address works only inside your own network.", NOTE))
    elif kind == "MX":
        if not data[0].text.isdigit():
            found.append(problem(data[0], "An MX record begins with a number, like “10 mail.example.com.”"))
        elif len(data) < 2:
            found.append(problem(data[0], "The name of the mail server is missing."))
    elif kind == "SRV":
        if len(data) != 4 or not all(t.text.isdigit() and int(t.text) < 65536 for t in data[:3]):
            found.append(problem(data[0]._replace(end=data[-1].end), "An SRV record has a priority, a weight, a port and a name."))
        elif not re.match(r"(\*|_[^.]+)\._[^.]+", record.name):
            found.append(problem(record.owner, "The name of an SRV record begins with the service and the protocol, like _sip._tcp.", WARNING))
    elif kind == "CAA":
        if len(data) != 3 or not data[0].text.isdigit() or int(data[0].text) > 255:
            found.append(problem(data[0]._replace(end=data[-1].end), "A CAA record looks like 0 issue \"letsencrypt.org\"."))
        elif data[1].text.lower() not in CAA_TAGS:
            found.append(problem(data[1], "“%s” is not a CAA tag. The usual ones are issue, issuewild and iodef." % data[1].text, WARNING))
    elif kind == "SOA":
        _soa(record, found)
    elif kind == "SPF":
        found.append(problem(record.kind, "Nobody reads the record type SPF any more. Use TXT.", ERROR, Fix("Use TXT", record.kind.start, record.kind.end, record.kind.text, "TXT")))


def _targets(record, zone, sets, complete, found):
    place = TARGET.get(record.type)
    if place is None or len(record.data) <= place:
        return
    token = record.data[place]
    if token.text == ".":
        return
    if is_ip(token.text):
        found.append(problem(token, "%s %s record points to a name, not to an address." % ("An" if record.type[0] in "MNAS" else "A", record.type)))
        return
    if not _name(token, record.origin, found, "target"):
        return
    if _dot(token, record.origin, found, True):
        return
    full = absolute(token.text, record.origin)
    if record.type == "CNAME" and full == record.name:
        found.append(problem(token, "The name points to itself."))
        return
    here = sets.get(full, {})
    if record.type in ("MX", "NS") and "CNAME" in here:
        found.append(problem(token, "%s has a CNAME. The name in an %s record needs its own A or AAAA record." % (full, record.type)))
    if not complete or zone == UNKNOWN or not (full == zone or full.endswith("." + zone)):
        return
    parents = [full.split(".", n)[n] for n in range(1, full.count(".") - zone.count(".") + 1)]
    if any("NS" in sets.get(p, {}) for p in [full] + parents if p != zone):
        return
    wanted = {"A", "AAAA", "CNAME", "ALIAS", "ANAME"}
    if here and not wanted & set(here) and record.type in ("MX", "NS", "SRV"):
        found.append(problem(token, "%s has no address in this zone." % full, WARNING))
    elif not here and not any("*." + p in sets for p in parents) and not any(name.endswith("." + full) for name in sets if record.type == "PTR"):
        found.append(problem(token, "%s is not in this zone." % full, WARNING))


def _mail(name, records, zone, spf_records, found):
    texts = [(r, txt(r)) for r in records]
    base = "" if zone == UNKNOWN else zone
    several = OrderedDict((("SPF", mail.is_spf), ("DMARC", mail.is_dmarc)))
    for what, test in several.items():
        same = [r for r, text in texts if test(text)]
        if what == "DMARC" and not name.startswith("_dmarc."):
            for r in same:
                found.append(problem(r.owner, "Receivers look for DMARC at _dmarc.%s, not here." % name))
            continue
        for r in same[1:]:
            found.append(problem(r.owner._replace(start=r.start, end=r.end), "There may be only one %s record for a name. With two, receivers use neither." % what))
    for r, text in texts:
        if name.startswith("_dmarc."):
            faults = mail.dmarc(text, name, base)
        elif "._domainkey." in name + ".":
            faults = mail.dkim(text)
        elif mail.is_spf(text):
            faults = mail.spf(text, name, spf_records)
        elif re.match(r"\s*v\s*=\s*spf1", text, re.I):
            faults = [(ERROR, "After v=spf1 comes a space, so receivers do not take this for an SPF record.")]
        else:
            continue
        span = r.data[0]._replace(end=r.data[-1].end)
        found.extend(problem(span, message, level) for level, message in faults)


def check(text, origin=""):
    """Every problem of a zone file, in the order of the text."""
    zone = parse(text, origin)
    found, base = list(zone.problems), zone.origin
    records = [r for r in zone.records if r.data]
    sets = OrderedDict()
    for r in records:
        sets.setdefault(r.name, OrderedDict()).setdefault(r.type, []).append(r)
    complete = any("SOA" in kinds for kinds in sets.values())
    good_texts = {id(r) for r in records if r.type == "TXT" and _text(r, found)}
    spf_records = {r.name: txt(r) for r in records if id(r) in good_texts and mail.is_spf(txt(r))}

    for r in records:
        if _name(r.owner, r.owner_origin, found):
            _dot(r.owner, r.owner_origin, found, False)
        _shape(r, base, found)
        _targets(r, base, sets, complete, found)

    for name, kinds in sets.items():
        if "CNAME" in kinds:
            first = kinds["CNAME"][0]
            for other in kinds["CNAME"][1:]:
                found.append(problem(other.owner._replace(start=other.start, end=other.end), "A name can have only one CNAME."))
            others = [k for k in kinds if k != "CNAME" and k not in WITH_CNAME]
            if name == base and complete:
                found.append(problem(first.kind, "The zone's own name cannot be a CNAME, because it has SOA and NS records. Use an A record, or the ALIAS type if your provider has it."))
            elif others:
                found.append(problem(first.kind, "A name with a CNAME can have no other record, and this one also has %s." % ", ".join(others)))
        for kind, same in kinds.items():
            seen = {}
            for r in same:
                value = tuple(t.text if t.quoted or kind == "TXT" else t.text.lower() for t in r.data)
                if value in seen and kind not in ("CNAME", "SOA"):
                    found.append(problem(r.owner._replace(start=r.start, end=r.end), "The same record is there twice.", WARNING))
                seen[value] = r
            ttls = {r.ttl for r in same if r.ttl is not None}
            if len(ttls) > 1 and kind not in ("RRSIG", "SOA"):
                odd = next(r for r in same if r.ttl != same[0].ttl)
                found.append(problem(odd.owner._replace(start=odd.start, end=odd.end), "The %s records of %s have different lifetimes (TTL). DNS allows only one for all of them." % (kind, name), WARNING))
        soa = kinds.get("SOA", [])
        for extra in soa[1:]:
            if [t.text.lower() for t in extra.data] == [t.text.lower() for t in soa[0].data]:
                continue  # a zone transfer begins and ends with it
            found.append(problem(extra.kind, "A zone has only one SOA record."))
        if soa and "NS" not in kinds:
            found.append(problem(soa[0].kind, "There is no NS record for %s, so the zone does not load." % name))
        elif soa and len(kinds["NS"]) == 1:
            found.append(problem(kinds["NS"][0].kind, "One name server is not enough: when it is down, the domain is down.", WARNING))
        empty = [r for r in kinds.get("MX", []) if len(r.data) > 1 and r.data[1].text == "."]
        if empty and len(kinds["MX"]) > 1:
            found.append(problem(empty[0].data[1], "“MX 0 .” says that this name takes no mail, so no other MX can stand beside it."))
        _mail(name, [r for r in kinds.get("TXT", []) if id(r) in good_texts], base, spf_records, found)
    found = [p._replace(fix=p.fix._replace(old=text[p.fix.start : p.fix.end])) if p.fix else p for p in found]
    return sorted(found, key=lambda p: (p.start, p.end))
