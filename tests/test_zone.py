"""The checks alone, without an editor: python3 -m unittest discover tests"""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from ..dnszone import check, parse
    from . import keys
except ImportError:
    sys.path[:0] = [ROOT, os.path.join(ROOT, "tests")]
    import keys

    from dnszone import check, parse

HEAD = """$ORIGIN example.com.
$TTL 3600
@ IN SOA ns1.example.net. admin.example.com. 1 7200 3600 1209600 3600
@ IN NS ns1.example.net.
@ IN NS ns2.example.net.
"""


def found(lines, head=HEAD, origin=""):
    text = head + lines + "\n"
    return [(p.level, text[p.start : p.end], p.message) for p in check(text, origin)]


def fixed(lines, head=HEAD):
    """The text after every offered repair."""
    text = head + lines + "\n"
    for p in sorted(check(text), key=lambda p: -p.start):
        if p.fix:
            assert text[p.fix.start : p.fix.end] == p.fix.old
            text = text[: p.fix.start] + p.fix.new + text[p.fix.end :]
    return text[len(head) : -1]


class Case(unittest.TestCase):
    def one(self, lines, level, marked, words, **more):
        result = found(lines, **more)
        self.assertEqual(len(result), 1, result)
        self.assertEqual(result[0][0], level, result)
        self.assertEqual(result[0][1], marked, result)
        self.assertIn(words, result[0][2])

    def none(self, lines, **more):
        self.assertEqual(found(lines, **more), [])


class Reading(Case):
    def test_a_good_zone_has_no_problems(self):
        with open(os.path.join(ROOT, "tests", "good.zone"), encoding="utf-8") as f:
            text = f.read()
        self.assertEqual(check(text), [])
        zone = parse(text)
        self.assertEqual(zone.origin, "example.com")
        self.assertEqual(len(zone.records), 18)
        self.assertEqual({r.name: r.ttl for r in zone.records}["mail.example.com"], 300)
        self.assertEqual({r.name: r.ttl for r in zone.records}["example.com"], 3600)

    def test_windows_line_ends_and_a_byte_order_mark(self):
        text = "\ufeff" + (HEAD + 'mail IN A 203.0.113.1\n@ IN TXT "v=spf1 -all"\n').replace("\n", "\r\n")
        self.assertEqual(check(text), [])
        self.assertEqual(parse(text).origin, "example.com")

    def test_a_dig_transfer_ends_with_the_same_soa(self):
        soa = "example.com. 3600 IN SOA ns1.example.net. admin.example.com. 1 7200 3600 1209600 3600\n"
        ns = "example.com. 3600 IN NS ns1.example.net.\nexample.com. 3600 IN NS ns2.example.net.\n"
        self.none(soa, head="; <<>> DiG 9.18 <<>> AXFR example.com\n" + soa + ns)

    def test_a_comment_after_a_cloudflare_record(self):
        self.none("www.example.com. 1 IN A 203.0.113.1 ; cf_tags=cf-proxied:true")

    def test_brackets(self):
        self.one("www A 203.0.113.1 )", "error", ")", "closes nothing")
        self.one("www TXT ( one", "error", "(", "never closed")

    def test_a_quotation_mark_that_stays_open(self):
        self.one('www TXT "one\nmail A 203.0.113.1', "error", '"one', "closing quotation mark")

    def test_types(self):
        self.one("www IN ADRESS 203.0.113.1", "error", "ADRESS", "not a record type")
        self.one(" www IN A 203.0.113.1", "error", "www", "begins with a space")
        self.one("www IN", "error", "IN", "type is missing")
        self.one("www IN A", "error", "A", "Nothing follows")
        self.none("www IN TYPE65280 \\# 4 0A000001")

    def test_a_space_before_the_first_name(self):
        self.one("  A 203.0.113.1", "error", "A", "there is none", head="")

    def test_instructions(self):
        self.none("$ORIGIN shop.example.com.\nwww A 203.0.113.1\n$INCLUDE other.zone\n$GENERATE 1-5 host$ A 10.0.0.$")
        self.one("$ORGIN shop.example.com.", "error", "$ORGIN", "does not know")

    def test_an_unknown_zone(self):
        self.none('@ A 203.0.113.1\nwww CNAME @\n@ TXT "v=spf1 -all"', head="")
        self.one("www CNAME shops.example.net", "warning", "shops.example.net", "a name inside the zone.", head="")
        self.one("www CNAME example.com", "error", "example.com", "example.com.example.com", head="", origin="example.com")


class Names(Case):
    def test_the_missing_dot(self):
        self.one("www CNAME example.com", "error", "example.com", "DNS reads example.com.example.com.")
        self.one("www.example.com A 203.0.113.1", "error", "www.example.com", "DNS reads www.example.com.example.com.")
        self.one("docs CNAME ghs.google.com", "warning", "ghs.google.com", "reads ghs.google.com.example.com")
        self.assertEqual(fixed("@ MX 10 mail.example.com"), "@ MX 10 mail.example.com.")

    def test_a_web_address(self):
        self.one("www CNAME https://example.net/", "error", "https://example.net/", "not web addresses")
        self.one("www CNAME example.net/shop", "error", "example.net/shop", "not web addresses")

    def test_a_name_in_arabic(self):
        self.one("www CNAME موقع.مصر.", "error", "موقع.مصر.", "xn--4gbrim.xn--wgbh1c.")
        self.assertEqual(fixed("متجر A 203.0.113.1"), "xn--pgbep1f A 203.0.113.1")

    def test_too_long(self):
        self.one("a" * 64 + " A 203.0.113.1", "error", "a" * 64, "too long")

    def test_addresses_where_names_belong(self):
        self.one("@ MX 10 203.0.113.1", "error", "203.0.113.1", "An MX record points to a name")
        self.one("www CNAME 203.0.113.1", "error", "203.0.113.1", "A CNAME record points to a name")

    def test_names_that_are_not_there(self):
        self.one("@ MX 10 mail", "warning", "mail", "mail.example.com is not in this zone")
        self.one('@ MX 10 mail\nmail TXT "x"', "warning", "mail", "has no address")
        self.none("@ MX 10 mail\n* A 203.0.113.1")
        self.none("@ MX 10 mail.office\noffice NS ns1.example.net.")
        self.none("@ MX 0 .")

    def test_a_cname_behind_mx(self):
        self.one("@ MX 10 mail\nmail CNAME host.example.net.", "error", "mail", "needs its own A or AAAA")

    def test_a_loop(self):
        self.one("www CNAME www", "error", "www", "points to itself")


class Records(Case):
    def test_addresses(self):
        self.one("www A 203.0.113.256", "error", "203.0.113.256", "not an IPv4 address")
        self.one("www A example.net.", "error", "example.net.", "belongs in a CNAME")
        self.one("www A 2001:db8::1", "error", "2001:db8::1", "an AAAA record")
        self.one("www AAAA 203.0.113.1", "error", "203.0.113.1", "an A record")
        self.one("www A 203.0.113.1 203.0.113.2", "error", "203.0.113.2", "its own line")
        self.one("www A 192.168.1.5", "note", "192.168.1.5", "your own network")

    def test_mx(self):
        self.one("@ MX mail.example.net.", "error", "mail.example.net.", "begins with a number")
        self.one("@ MX 10", "error", "10", "missing")
        self.one("@ MX 0 .\n@ MX 10 mail.example.net.", "error", ".", "no other MX")

    def test_srv_and_caa(self):
        self.one("_sip._tcp SRV 10 sip.example.net.", "error", "10 sip.example.net.", "a priority, a weight, a port and a name")
        self.one("sip SRV 10 0 5060 sip.example.net.", "warning", "sip", "_sip._tcp")
        self.one("@ CAA letsencrypt.org", "error", "letsencrypt.org", "looks like")
        self.one('@ CAA 0 isue "letsencrypt.org"', "warning", "isue", "not a CAA tag")

    def test_soa_and_ns(self):
        head = "$ORIGIN example.com.\n"
        self.one("@ 60 SOA ns1.example.net. admin@example.com. 1 2 3 4 5\n@ 60 NS a.example.net.\n@ 60 NS b.example.net.", "error", "admin@example.com.", "instead of the @", head=head)
        self.one("@ 60 SOA ns1.example.net. admin 1 2 3 4\n@ 60 NS a.example.net.\n@ 60 NS b.example.net.", "error", "SOA", "7 values, this one has 6", head=head)
        self.one("@ 60 SOA ns1.example.net. admin 1 2 3 4 5", "error", "SOA", "no NS record", head=head)
        self.one("@ 60 SOA ns1.example.net. admin 1 2 3 4 5\n@ 60 NS a.example.net.", "warning", "NS", "One name server", head=head)
        self.one("@ IN SOA other.example.net. admin 1 2 3 4 5", "error", "SOA", "only one SOA")

    def test_names_after_another_origin(self):
        self.none("$ORIGIN shop.example.com.\nwww CNAME web\nweb A 203.0.113.1")
        self.one("$ORIGIN shop.example.com.\nwww CNAME web\n$ORIGIN example.com.\nweb A 203.0.113.1", "warning", "web", "web.shop.example.com is not in this zone")
        self.one("$ORIGIN shop.example.com.\nwww CNAME www.shop.example.com", "error", "www.shop.example.com", "reads www.shop.example.com.shop.example.com.")
        # A line without a name goes on with the name above it, wherever the origin is by then
        names = [r.name for r in parse("$ORIGIN example.com.\nwww A 203.0.113.1\n$ORIGIN shop.example.com.\n  TXT x\n").records]
        self.assertEqual(names, ["www.example.com", "www.example.com"])

    def test_cname_and_others(self):
        self.one('www CNAME example.net.\nwww TXT "x"', "error", "CNAME", "also has TXT")
        self.one("www CNAME example.net.\nwww CNAME example.org.", "error", "www CNAME example.org.", "only one CNAME")
        self.one("@ CNAME example.net.", "error", "CNAME", "zone's own name cannot")

    def test_twice_and_ttl(self):
        self.one("www A 203.0.113.1\nWWW A 203.0.113.1", "warning", "WWW A 203.0.113.1", "there twice")
        self.one("www 60 A 203.0.113.1\nwww 90 A 203.0.113.2", "warning", "www 90 A 203.0.113.2", "different lifetimes")

    def test_text(self):
        self.one("_dmarc TXT v=DMARC1; p=none", "error", "; p=none", "starts a comment")
        self.assertEqual(fixed("_dmarc TXT v=DMARC1; p=none"), '_dmarc TXT "v=DMARC1; p=none"')
        self.one("@ TXT v=spf1 mx -all", "error", "v=spf1 mx -all", "needs quotation marks")
        self.assertEqual(fixed("@ TXT v=spf1 mx -all"), '@ TXT "v=spf1 mx -all"')
        self.one('@ TXT "%s"' % ("x" * 256), "error", '"%s"' % ("x" * 256), "256")
        self.assertEqual(fixed('@ TXT "%s"' % ("x" * 256)), '@ TXT "%s" "x"' % ("x" * 255))
        self.none("@ TXT google-site-verification=abc")


class Mail(Case):
    def spf(self, text, level, words):
        self.one('@ TXT "%s"' % text, level, '"%s"' % text, words)

    def test_spf(self):
        self.one('@ TXT "v=spf1 mx -all"\n@ TXT "v=spf1 a -all"', "error", '@ TXT "v=spf1 a -all"', "only one SPF")
        self.spf("v=spf1 mx +all", "error", "every server in the world")
        self.spf("v=spf1 mx all", "error", "every server in the world")
        self.spf("v=spf1 mx ?all", "warning", "says nothing")
        self.spf("v=spf1 mx", "warning", "does not say what to do")
        self.spf("v=spf1 -all mx", "warning", "Nothing after")
        self.spf("v=spf1 ptr -all", "warning", "not to use it")
        self.spf("v=spf1 ip4:203.0.113.300 -all", "error", "not an IPv4")
        self.spf("v=spf1 ip4:2001:db8::/32 -all", "error", "write ip6")
        self.spf("v=spf1 include: -all", "error", "names no domain")
        self.spf("v=spf1 inlcude:example.net -all", "error", "does not know")
        self.spf("v=spf1; mx -all", "error", "After v=spf1 comes a space")
        self.none('@ TXT "v=spf1 a:mail.example.net/28 mx//64 ip6:2001:db8::/32 exists:%{i}.example.net redirect=_spf.example.net"')
        self.one("@ SPF \"v=spf1 -all\"", "error", "SPF", "Use TXT")

    def test_pieces_without_a_space(self):
        self.one('@ TXT "v=spf1 include:a.example.net" "include:b.example.net -all"', "error", '"v=spf1 include:a.example.net" "include:b.example.net -all"', "A space is missing")

        self.spf("v=spf1 include:a.example.net~all", "error", "A space is missing")
        self.spf("v=spf1 ip4:203.0.113.1include:a.example.net -all", "error", "A space is missing")

    def test_spf_lookups(self):
        ten = " ".join("include:s%d.example.net" % n for n in range(10))
        self.none('@ TXT "v=spf1 %s -all"' % ten)
        self.spf("v=spf1 mx %s -all" % ten, "error", "at least 11")
        inner = " ".join("include:s%d.example.net" % n for n in range(6))
        self.one('@ TXT "v=spf1 a mx exists:x.example.net include:_spf.example.com include:o.example.net -all"\n_spf TXT "v=spf1 %s ~all"' % inner, "error", '"v=spf1 a mx exists:x.example.net include:_spf.example.com include:o.example.net -all"', "at least 11")

    def test_spf_that_includes_itself(self):
        self.none('@ TXT "v=spf1 include:example.com -all"')

    def dmarc(self, text, level, words):
        self.one('_dmarc TXT "%s"' % text, level, '"%s"' % text, words)

    def test_dmarc(self):
        self.none('_dmarc TXT "v=DMARC1; p=reject; sp=none; np=reject; adkim=s; aspf=r; fo=1:d:s; t=y; rua=mailto:a@example.com!10m,mailto:b@mail.example.com;"')
        self.one('@ TXT "v=DMARC1; p=none"', "error", "@", "_dmarc.example.com")
        self.dmarc("v=dmarc1; p=none", "error", "exactly these letters")
        self.dmarc("p=none; v=DMARC1", "error", "exactly these letters")
        self.dmarc("v=DMARC1; p=block", "error", "none or quarantine or reject")
        self.dmarc("v=DMARC1; p=none; p=reject", "error", "there twice")
        self.dmarc("v=DMARC1; p=none; pct=50", "warning", "t=y")
        self.dmarc("v=DMARC1; p=none; pct=100", "warning", "Leave it out")
        self.dmarc("v=DMARC1; p=none; ri=3600", "warning", "removed")
        self.dmarc("v=DMARC1; p=none; rau=mailto:a@example.com", "warning", "does not know")
        self.dmarc("v=DMARC1; p=none; rua=a@example.com", "error", "mailto:")
        self.dmarc("v=DMARC1; p=none; fo=2", "error", "0, 1, d and s")
        self.dmarc("v=DMARC1; p=none; sp none", "error", "has no value")
        self.dmarc("v=DMARC1; sp=none", "warning", "no “p”")
        self.dmarc("v=DMARC1; p=none; rua=mailto:a@reports.example.net", "note", "example.com._report._dmarc.reports.example.net")
        self.one('_dmarc TXT "v=DMARC1; p=none"\n_dmarc TXT "v=DMARC1; p=reject"', "error", '_dmarc TXT "v=DMARC1; p=reject"', "use neither")

    def key(self, value):
        parts = [value[i : i + 200] for i in range(0, len(value), 200)]
        return "k1._domainkey TXT " + " ".join('"%s"' % p for p in parts)

    def test_dkim(self):
        self.none(self.key("v=DKIM1; k=rsa; p=" + keys.RSA_2048))
        self.assertIn("weak", found(self.key("v=DKIM1; p=" + keys.RSA_1024))[0][2])
        self.assertIn("too short", found(self.key("p=" + keys.RSA_512))[0][2])
        self.assertIn("not complete", found(self.key("p=" + keys.RSA_2048[:200]))[0][2])
        self.assertIn("damaged", found(self.key("p=" + keys.RSA_2048[:-3]))[0][2])
        self.assertIn("withdrawn", found(self.key("v=DKIM1; p="))[0][2])
        self.assertIn("missing", found(self.key("v=DKIM1; k=rsa"))[0][2])
        self.none(self.key("v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo="))
        self.assertIn("32 bytes", found(self.key("k=ed25519; p=" + keys.RSA_512))[0][2])


class Robust(unittest.TestCase):
    def test_no_cut_makes_it_fall(self):
        with open(os.path.join(ROOT, "tests", "good.zone"), encoding="utf-8") as f:
            text = f.read() + self.odd
        for n in range(0, len(text), 3):
            check(text[:n])
            check(text[n:])

    odd = '\n\\ "\\\n( ) ;\n$ORIGIN\n@\n@ TXT ""\n@ CAA 0\n@ SRV\n@ SOA\n_dmarc TXT ";;=;"\nx._domainkey TXT "p=MA=="\n.. A .\n@ MX 1 ..\n@ IN SPF\n'


if __name__ == "__main__":
    unittest.main()
