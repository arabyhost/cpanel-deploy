"""A small DNS for the tests, in place of the resolvers."""

from unittest import mock
from urllib.parse import parse_qs, urlsplit

from customer_domains.dns import TYPES

REGISTERED = {"example.com": "example.com", "saas-example.com": "saas-example.com", "example.com.eg": "example.com.eg"}


class Zones:
    def __init__(self, records=None, down=()):
        self.records = {"customers.saas-example.com": {"A": ["203.0.113.10"]}, **(records or {})}
        self.down = down
        self.asked = []

    def __call__(self, url, timeout):
        address = urlsplit(url)
        self.asked.append(url)
        if address.hostname in self.down:
            raise TimeoutError(address.hostname)
        question = parse_qs(address.query)
        return self.answer(question["name"][0], question["type"][0])

    def answer(self, name, kind):
        found = self.records.get(name, {})
        answers = [{"type": TYPES["CNAME"], "data": to + "."} for to in found.get("CNAME", ())]
        for to in found.get("CNAME", ()):
            answers += [{"type": TYPES[kind], "data": value} for value in self.records.get(to, {}).get(kind, ())]
        if kind != "CNAME":
            answers += [{"type": TYPES[kind], "data": value} for value in found.get(kind, ())]
        ends = ("com.eg", "eg", "com")
        zone = next((z for z in (*REGISTERED, *ends) if name == z or name.endswith("." + z)), "")
        exists = bool(found) or name in REGISTERED or any(other.endswith("." + name) for other in self.records)
        soa = {"name": zone + ".", "type": TYPES["SOA"], "data": "ns1. host. 1 2 3 4 5"}
        if kind == "SOA" and name == zone:
            return {"Status": 0, "Answer": [soa]}
        return {"Status": 0 if exists else 3, "Answer": answers, "Authority": [] if answers else [soa]}


def dns(records=None, **options):
    return mock.patch("customer_domains.dns.fetch", Zones(records, **options))
