from django.test import SimpleTestCase

from customer_domains.compare import compare
from customer_domains.dns import DNSUnavailable
from tests.zones import dns

TARGET = "customers.saas-example.com"
OURS = {"target": TARGET, "addresses": ["203.0.113.10"]}


def look(name, records, **options):
    with dns(records):
        return compare(name, **{**OURS, **options})


class WhereItLeads(SimpleTestCase):
    def test_subdomain_with_the_right_alias(self):
        found = look("shop.example.com", {"shop.example.com": {"CNAME": [TARGET]}})
        self.assertEqual(found.problems, [])
        self.assertEqual(
            found.records, [{"type": "CNAME", "host": "shop", "name": "shop.example.com", "value": TARGET, "ok": True}]
        )

    def test_a_flattened_alias_is_right_too(self):
        self.assertEqual(look("shop.example.com", {"shop.example.com": {"A": ["203.0.113.10"]}}).problems, [])

    def test_bare_domain_gets_the_address(self):
        found = look("example.com", {"example.com": {"A": ["203.0.113.10"]}})
        self.assertEqual([(r["type"], r["host"], r["ok"]) for r in found.records], [("A", "@", True)])
        both = look(
            "example.com", {"example.com": {"A": ["203.0.113.10"]}}, addresses=["203.0.113.10", "2001:DB8:0::1"]
        )
        self.assertEqual([(r["type"], r["value"], r["ok"]) for r in both.records][1], ("AAAA", "2001:db8::1", False))
        self.assertEqual(both.problems, [])

    def test_bare_domain_without_fixed_addresses(self):
        found = look("example.com", {"example.com": {"A": ["203.0.113.10"]}}, addresses=())
        self.assertEqual([(r["type"], r["value"], r["ok"]) for r in found.records], [("ALIAS", TARGET, True)])

    def test_what_is_wrong(self):
        for code, name, records, seen in (
            ("no_record", "shop.example.com", {}, []),
            ("other_server", "shop.example.com", {"shop.example.com": {"A": ["198.51.100.7"]}}, ["198.51.100.7"]),
            (
                "old_address_left",
                "example.com",
                {"example.com": {"A": ["203.0.113.10", "198.51.100.7"]}},
                ["198.51.100.7"],
            ),
            ("behind_cloudflare", "example.com", {"example.com": {"A": ["104.21.3.4"]}}, ["104.21.3.4"]),
            (
                "old_ipv6_left",
                "example.com",
                {"example.com": {"A": ["203.0.113.10"], "AAAA": ["2001:db8:ffff::1"]}},
                ["2001:db8:ffff::1"],
            ),
        ):
            with self.subTest(code):
                self.assertEqual(look(name, records).problems, [{"code": code, "found": seen}])

    def test_names_nobody_registered(self):
        for name in ("nobody.com", "shop.nobody.com", "shop.nobody.com.eg"):
            with self.subTest(name):
                found = look(name, {})
                self.assertEqual((found.codes, found.records), (["not_registered"], []))


class Proof(SimpleTestCase):
    def test_missing_different_and_right(self):
        shop = {"shop.example.com": {"CNAME": [TARGET]}}
        self.assertEqual(look("shop.example.com", shop, proof="abcdef").codes, ["proof_missing"])
        for text, codes in (('"other"', ["proof_differs"]), ('"abcdef"', []), ("abcdef", []), ('"abc" "def"', [])):
            with self.subTest(text):
                found = look("shop.example.com", {**shop, "_verify.shop.example.com": {"TXT": [text]}}, proof="abcdef")
                self.assertEqual(found.codes, codes)
        self.assertEqual(found.records[-1]["host"], "_verify.shop")


class CertificateAuthority(SimpleTestCase):
    def test_a_refusal_on_the_parent(self):
        records = {
            "shop.example.com": {"CNAME": [TARGET]},
            "example.com": {"CAA": ['0 issue "ca.example; policy=ev"', '0 iodef "mailto:a@example.com"']},
        }
        found = look("shop.example.com", records, authorities=("letsencrypt.org",))
        self.assertEqual(found.codes, ["certificate_blocked"])
        self.assertEqual((found.records[-1]["host"], found.records[-1]["value"]), ("@", '0 issue "letsencrypt.org"'))
        # 0 issue "letsencrypt.org" in the form of RFC 3597
        records["example.com"]["CAA"].append("\\# 22 00 05 69 73 73 75 65 6c 65 74 73 65 6e 63 72 79 70 74 2e 6f 72 67")
        self.assertEqual(look("shop.example.com", records, authorities=("letsencrypt.org",)).codes, [])


class Resolvers(SimpleTestCase):
    def test_the_second_answers_when_the_first_does_not(self):
        with dns({"shop.example.com": {"CNAME": [TARGET]}}, down=["cloudflare-dns.com"]) as fetch:
            self.assertEqual(compare("shop.example.com", **OURS).problems, [])
        self.assertTrue(any("dns.google" in url for url in fetch.asked))

    def test_silence_is_not_a_fault_of_the_domain(self):
        with dns(down=["cloudflare-dns.com", "dns.google"]), self.assertRaises(DNSUnavailable):
            compare("shop.example.com", **OURS)
