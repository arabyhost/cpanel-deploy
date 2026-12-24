"""Turns the text of a zone file (RFC 1035, section 5) into records that remember where they stand."""
import re
from collections import namedtuple

Token = namedtuple("Token", "text start end quoted")
Fix = namedtuple("Fix", "label start end old new")
Problem = namedtuple("Problem", "start end level message fix")
# `origin` is what the names in the data belong to, `owner_origin` the same for the name itself: $ORIGIN can come between them.
Record = namedtuple("Record", "name type data ttl owner kind start end comment origin owner_origin")
Zone = namedtuple("Zone", "records problems origin")

ERROR, WARNING, NOTE = "error", "warning", "note"

# Stands for the name of the zone when the text does not say it.
UNKNOWN = "@"

CLASSES = {"IN", "CH", "HS", "CS"}
TYPES = set(
    """A AAAA AFSDB ALIAS ANAME APL CAA CDNSKEY CDS CERT CNAME CSYNC DHCID DLV DNAME DNSKEY DS EUI48
    EUI64 HINFO HIP HTTPS IPSECKEY KEY KX LOC MX NAPTR NS NSEC NSEC3 NSEC3PARAM OPENPGPKEY PTR RP RRSIG
    SIG SMIMEA SOA SPF SRV SSHFP SVCB TA TKEY TLSA TSIG TXT URI ZONEMD""".split()
)
TTL = re.compile(r"\d+$|(\d+[smhdw])+$", re.I)
UNITS = {"s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800}


def problem(where, message, level=ERROR, fix=None):
    return Problem(where.start, where.end, level, message, fix)


def seconds(text):
    if text.isdigit():
        return int(text)
    return sum(int(n) * UNITS[unit.lower()] for n, unit in re.findall(r"(\d+)([smhdw])", text, re.I))


def unescape(text):
    """The characters behind \\. and \\065."""
    return re.sub(r"\\(\d{3}|.)", lambda m: chr(int(m[1]) & 255) if len(m[1]) == 3 else m[1], text, flags=re.S)


def absolute(name, origin):
    """A name as DNS reads it, in small letters and without the dot at the end."""
    if name == "@":
        return origin
    if name.endswith(".") and not name.endswith("\\."):
        return name[:-1].lower()
    return (name + ("." + origin if origin else "")).lower()


def _entries(text, problems):
    """The entries of the file: tokens, whether the first one stands at the edge, and the comment."""
    tokens, comment, depth, opened = [], None, 0, None
    at_edge = True
    i, line_start, size = 0, 0, len(text)
    while i < size:
        c = text[i]
        if c == "\n":
            i += 1
            line_start = i
            if depth == 0:
                if tokens:
                    yield tokens, at_edge, comment
                tokens, comment = [], None
        elif c in " \t\r\f\v\ufeff":
            i += 1
        elif c == ";":
            end = text.find("\n", i)
            end = size if end < 0 else end
            if tokens and comment is None:
                comment = Token(text[i:end].rstrip("\r"), i, end, False)
            i = end
        elif c == "(":
            depth += 1
            opened = opened or Token(c, i, i + 1, False)
            i += 1
        elif c == ")":
            if depth == 0:
                problems.append(problem(Token(c, i, i + 1, False), "This bracket closes nothing."))
            else:
                depth -= 1
                opened = opened if depth else None
            i += 1
        else:
            start = i
            if c == '"':
                i += 1
                while i < size and text[i] not in '"\n':
                    i += 2 if text[i] == "\\" and text[i + 1 : i + 2] not in ("", "\n") else 1
                closed = i < size and text[i] == '"'
                token = Token(text[start + 1 : i].rstrip("\r"), start, i + closed, True)
                if not closed:
                    problems.append(problem(token, "The closing quotation mark is missing."))
                i += closed
            else:
                while i < size and text[i] not in ' \t\r\n;()"':
                    i += 2 if text[i] == "\\" and text[i + 1 : i + 2] not in ("", "\n") else 1
                token = Token(text[start:i], start, i, False)
            if not tokens:
                at_edge = start == line_start or text[line_start:start] == "\ufeff"
            tokens.append(token)
    if opened:
        problems.append(problem(opened, "This bracket is never closed, so DNS reads the rest of the file as one record."))
    if tokens:
        yield tokens, at_edge, comment


def parse(text, origin=""):
    """All records of a zone. `origin` is the zone's name, for a text that does not say it."""
    problems, records = [], []
    origin = origin.strip(".").lower() or UNKNOWN
    zone = origin
    default_ttl = last_ttl = None
    owner = owner_origin = None
    for tokens, at_edge, comment in _entries(text, problems):
        first = tokens[0]
        if at_edge and first.text.startswith("$") and not first.quoted:
            word = first.text.upper()
            if word == "$ORIGIN" and len(tokens) > 1:
                origin = absolute(tokens[1].text, origin)
                zone = origin if zone == UNKNOWN else zone
            elif word == "$TTL" and len(tokens) > 1 and TTL.match(tokens[1].text):
                default_ttl = seconds(tokens[1].text)
            elif word not in ("$INCLUDE", "$GENERATE"):
                problems.append(problem(first, "DNS does not know this instruction, or its value is missing."))
            continue

        rest = tokens
        if at_edge:
            owner, owner_origin, rest = first, origin, tokens[1:]
        elif owner is None:
            problems.append(problem(first, "The line begins with a space, so it belongs to the name above it, and there is none."))
            continue
        ttl = kind = None
        for n, token in enumerate(rest):
            word = token.text.upper()
            if word in TYPES or re.match(r"TYPE\d+$", word):
                kind, rest = token, rest[n + 1 :]
                break
            if TTL.match(token.text) and ttl is None:
                ttl = seconds(token.text)
            elif word not in CLASSES:
                if n == 0 and not at_edge:
                    message = "The line begins with a space, so it belongs to the name above it and DNS reads “%s” as a record type."
                    message += " Remove the space if it is a name."
                else:
                    message = "“%s” is not a record type."
                problems.append(problem(token, message % token.text))
                break
        else:
            problems.append(problem(tokens[-1], "The record type is missing."))
        if kind is None:
            continue
        if kind.text.upper() == "SOA" and origin == UNKNOWN and owner.text.endswith("."):
            origin = zone = owner_origin = absolute(owner.text, "")
        last_ttl = ttl if ttl is not None else default_ttl if default_ttl is not None else last_ttl
        records.append(
            Record(
                absolute(owner.text, owner_origin), kind.text.upper(), rest, last_ttl, owner, kind,
                tokens[0].start, tokens[-1].end, comment, origin, owner_origin,
            )
        )
        if not rest:
            problems.append(problem(kind, "Nothing follows the record type."))
    return Zone(records, problems, zone)
