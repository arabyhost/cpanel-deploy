"""DNS over HTTPS, in the JSON form Cloudflare and Google both speak, so there is no DNS library to install."""

import json
import re
from dataclasses import dataclass, field
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

RESOLVERS = ("https://cloudflare-dns.com/dns-query", "https://dns.google/resolve")
TYPES = {"A": 1, "NS": 2, "CNAME": 5, "SOA": 6, "TXT": 16, "AAAA": 28, "CAA": 257}


class DNSUnavailable(Exception):
    """No resolver answered. It says nothing about the domain."""


@dataclass
class Answer:
    exists: bool
    zone: str = ""
    aliases: list = field(default_factory=list)
    values: list = field(default_factory=list)


def _plain(name):
    return str(name).lower().rstrip(".")


def _read_caa(data):
    r"""`\# 22 00 05 69 73 …` (RFC 3597), the way some resolvers write a CAA record, to `0 issue "ca.example"`."""
    if not data.startswith("\\#"):
        return data
    raw = bytes.fromhex("".join(data.split()[2:]))
    tag_ends = 2 + raw[1]
    return f'{raw[0]} {raw[2:tag_ends].decode("ascii", "replace")} "{raw[tag_ends:].decode("ascii", "replace")}"'


def _read_txt(data):
    """`"v=1" "2"` becomes v=12: a long TXT record travels in pieces."""
    if not data.startswith('"'):
        return data
    return "".join(re.sub(r"\\(.)", r"\1", part) for part in re.findall(r'"((?:[^"\\]|\\.)*)"', data))


READ = {"TXT": _read_txt, "CAA": _read_caa, "SOA": str}


def fetch(url, timeout):
    """One question to one resolver. Tests put their own function here."""
    # The address comes from the settings, never from a visitor.
    with urlopen(Request(url, headers={"Accept": "application/dns-json"}), timeout=timeout) as response:  # noqa: S310
        return json.load(response)


def ask(name, kind, resolvers=RESOLVERS, timeout=5):
    reason = None
    for resolver in resolvers:
        try:
            reply = fetch(f"{resolver}?{urlencode({'name': name, 'type': kind})}", timeout)
        except (URLError, OSError, ValueError) as error:
            reason = error
            continue
        # 0 is an answer and 3 means the name does not exist. Anything else says nothing about the name.
        if reply.get("Status") not in (0, 3):
            reason = f"{resolver} answered DNS status {reply.get('Status')}"
            continue
        answers = reply.get("Answer") or []
        soa = next((a for a in [*answers, *(reply.get("Authority") or [])] if a["type"] == TYPES["SOA"]), None)
        read = READ.get(kind, _plain)
        return Answer(
            exists=reply["Status"] == 0,
            zone=_plain(soa["name"]) if soa else "",
            aliases=[_plain(a["data"]) for a in answers if a["type"] == TYPES["CNAME"]],
            values=[read(a["data"]) for a in answers if a["type"] == TYPES[kind]],
        )
    raise DNSUnavailable(f"DNS did not answer for {name} ({kind}): {reason}")
