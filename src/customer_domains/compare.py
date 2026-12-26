"""What is missing between a customer's domain and your server, record by record."""

import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from functools import partial
from ipaddress import ip_address, ip_network

from customer_domains import dns

# Zones where people register names. A name that stops here has no owner yet, or no nameservers.
REGISTRY = re.compile(
    r"(ac|biz|co|com|edu|gen|go|gov|gob|gouv|info|me|mil|ne|net|nom|or|org|sch|web)\.[a-z]{2}|[^.]*",
)
# https://www.cloudflare.com/ips-v4
CLOUDFLARE = [
    ip_network("173.245.48.0/20"),
    ip_network("103.21.244.0/22"),
    ip_network("103.22.200.0/22"),
    ip_network("103.31.4.0/22"),
    ip_network("141.101.64.0/18"),
    ip_network("108.162.192.0/18"),
    ip_network("190.93.240.0/20"),
    ip_network("188.114.96.0/20"),
    ip_network("197.234.240.0/22"),
    ip_network("198.41.128.0/17"),
    ip_network("162.158.0.0/15"),
    ip_network("104.16.0.0/13"),
    ip_network("104.24.0.0/14"),
    ip_network("172.64.0.0/13"),
    ip_network("131.0.72.0/22"),
]


@dataclass
class Result:
    zone: str = ""
    records: list = field(default_factory=list)
    problems: list = field(default_factory=list)

    @property
    def codes(self):
        return [problem["code"] for problem in self.problems]

    def problem(self, code, found=()):
        self.problems.append({"code": code, "found": list(found)})


def _zone_of(name, ask):
    """The zone a name lives in, read from the DNS itself, so there is no list of endings to keep up to date."""
    at = name
    while "." in at:
        answer = ask(at, "SOA")
        # Behind an alias the answer is about the alias's target, so ask about the name above it.
        if not answer.aliases and answer.zone and (at == answer.zone or at.endswith("." + answer.zone)):
            return answer.zone
        at = at.partition(".")[2]
    return ""


def _caa_of(name, zone, ask):
    """The CAA records that decide who may issue a certificate: the nearest name that has any (RFC 8659)."""
    at = name
    while True:
        values = ask(at, "CAA").values
        if values or at == zone or "." not in at:
            return at, values
        at = at.partition(".")[2]


def _may_issue(records, authorities):
    tags = (re.match(r'\d+\s+issue\s+"?([^";]*)', record, re.IGNORECASE) for record in records)
    issuers = [tag[1].strip().lower() for tag in tags if tag]
    return not issuers or any(issuer in authorities for issuer in issuers)


def _in_cloudflare(address):
    return any(ip_address(address) in block for block in CLOUDFLARE)


def _one_form(addresses):
    """One spelling for an address: "2001:DB8:0::1" and "2001:db8::1" are the same."""
    return [str(ip_address(address)) for address in addresses]


def _host(name, zone):
    """What most DNS panels want in their "host" field."""
    return "@" if name == zone else name.removesuffix("." + zone)


def _where_it_leads(result, name, seen, target, addresses):
    """Compares the addresses of the name with yours."""
    own = _one_form(addresses)
    v4, v6 = _one_form(seen["a"].values), _one_form(seen["aaaa"].values)
    # The target's own addresses count too: some DNS panels flatten an alias into them.
    ours = {*own, *_one_form(seen["target_a"].values), *_one_form(seen["target_aaaa"].values)}
    aliased = bool(target) and target in seen["a"].aliases
    wrong = [] if aliased else [ip for ip in v4 if ip not in ours]
    wrong6 = [] if aliased else [ip for ip in v6 if ip not in ours]
    right = aliased or (bool(v4) and not wrong)

    record = partial(dict, host=_host(name, result.zone), name=name)
    if target and name != result.zone:
        result.records.append(record(type="CNAME", value=target, ok=right and not wrong6))
    elif own:
        for ip in own:
            kind, seen_there = ("AAAA", v6) if ":" in ip else ("A", v4)
            result.records.append(record(type=kind, value=ip, ok=ip in seen_there))
    else:
        # A name on its own cannot hold a CNAME (RFC 1034), so without fixed addresses it takes the DNS panel's ALIAS.
        result.records.append(record(type="ALIAS", value=target, ok=right and not wrong6))

    if not v4 and not aliased:
        result.problem("no_record")
    elif wrong and all(_in_cloudflare(ip) for ip in wrong):
        result.problem("behind_cloudflare", wrong)
    elif wrong:
        result.problem("old_address_left" if len(wrong) < len(v4) else "other_server", wrong)
    # Browsers and certificate authorities try IPv6 first, so one forgotten AAAA keeps sending them to the old server.
    if right and wrong6:
        result.problem("old_ipv6_left", wrong6)


def compare(name, *, target="", addresses=(), proof="", label="_verify", authorities=(), **dns_options):
    """`name` is already clean. `proof` is the TXT value to look for, or empty when the domain was proved before."""
    ask = partial(dns.ask, **dns_options)
    nothing = dns.Answer(exists=False)
    with ThreadPoolExecutor(max_workers=6) as pool:
        zone = pool.submit(_zone_of, name, ask)
        questions = {
            "a": (name, "A"),
            "aaaa": (name, "AAAA"),
            "target_a": (target, "A"),
            "target_aaaa": (target, "AAAA"),
        }
        waiting = {key: pool.submit(ask, *question) for key, question in questions.items() if question[0]}
        seen = {key: waiting[key].result() if key in waiting else nothing for key in questions}
        zone = zone.result()

    result = Result()
    if not zone or (REGISTRY.fullmatch(zone) and not seen["a"].exists):
        # Nobody can add a record to a domain that is not there yet.
        result.problem("not_registered")
        return result
    result.zone = zone
    _where_it_leads(result, name, seen, target, addresses)

    if proof:
        at = f"{label}.{name}"
        values = ask(at, "TXT").values
        found = proof in values
        result.records.append({"type": "TXT", "host": _host(at, zone), "name": at, "value": proof, "ok": found})
        if not found:
            result.problem("proof_differs" if values else "proof_missing")
    if authorities:
        at, values = _caa_of(name, zone, ask)
        if not _may_issue(values, authorities):
            result.problem("certificate_blocked", values)
            # Next to the ones that refuse us: a name with a CNAME cannot hold a CAA record of its own.
            value = f'0 issue "{authorities[0]}"'
            result.records.append({"type": "CAA", "host": _host(at, zone), "name": at, "value": value, "ok": False})
    return result
