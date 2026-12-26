from datetime import timedelta
from io import StringIO

from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.checks import run_checks
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.test import TestCase, override_settings
from django.utils import timezone, translation

from customer_domains.signals import domain_connected, domain_failing, domain_released
from tests.shop.models import Shop, ShopDomain
from tests.zones import dns

RIGHT = {"CNAME": ["customers.saas-example.com"]}


class Domains(TestCase):
    def setUp(self):
        cache.clear()
        self.mona = Shop.objects.create(title="Mona's shop")
        self.sami = Shop.objects.create(title="Sami's shop")
        self.sent = []
        for name, signal in {
            "connected": domain_connected,
            "failing": domain_failing,
            "released": domain_released,
        }.items():
            receiver = self.listen(name)
            signal.connect(receiver)
            self.addCleanup(signal.disconnect, receiver)

    def listen(self, name):
        return lambda sender, domain, **_: self.sent.append((name, domain.pk))

    def add(self, shop, name="shop.example.com"):
        return ShopDomain.objects.create(shop=shop, name=name)

    def proved(self, *domains):
        zones = {"shop.example.com": RIGHT}
        zones["_verify.shop.example.com"] = {"TXT": [f'"{d.proof}"' for d in domains]}
        return dns(zones)

    def connect(self, domain):
        with self.proved(domain):
            self.assertTrue(domain.check_dns())
        return domain


class Connecting(Domains):
    def test_from_the_first_message_to_connected(self):
        domain = self.add(self.mona, "https://Shop.Example.com/")
        with dns():
            self.assertFalse(domain.check_dns())
        self.assertEqual(
            domain.messages,
            [
                "shop.example.com has no record yet. Add the one below at your DNS provider.",
                "Add the TXT record below, to show that shop.example.com is yours.",
            ],
        )
        with translation.override("ar"):
            self.assertIn("\u2066shop.example.com\u2069", domain.messages[0])
        self.connect(domain)
        domain.refresh_from_db()
        self.assertEqual((domain.name, domain.problems), ("shop.example.com", []))
        self.assertEqual(self.sent, [("connected", domain.pk)])

    def test_only_the_one_who_proves_it_gets_it(self):
        mona, thief = self.add(self.mona), self.add(self.sami)
        with self.proved(mona):
            self.assertFalse(thief.check_dns())
            self.assertTrue(mona.check_dns())
        self.assertEqual([p["code"] for p in thief.problems], ["proof_differs"])

    def test_a_new_owner_takes_it_over(self):
        old, new = self.connect(self.add(self.mona)), self.add(self.sami)
        proof = old.proof
        self.connect(new)
        old.refresh_from_db()
        self.assertFalse(old.is_connected)
        self.assertNotEqual(old.proof, proof)
        self.assertEqual(ShopDomain.objects.serving("shop.example.com"), new)
        self.assertEqual(self.sent[1:], [("released", old.pk), ("connected", new.pk)])

    def test_a_new_name_needs_a_new_proof(self):
        def by_saving(domain):
            domain.name = "bank.example.com"
            domain.save()

        def by_one_field(domain):
            domain.name = "bank.example.com"
            domain.save(update_fields=["name"])

        def by_an_old_copy(domain):
            copy = ShopDomain.objects.get(pk=domain.pk)
            copy.connected_at, copy.name = None, "bank.example.com"
            copy.save(update_fields=["name"])

        def by_update(domain):
            ShopDomain.objects.filter(pk=domain.pk).update(name="bank.example.com")

        def by_bulk_update(domain):
            domain.name = "bank.example.com"
            ShopDomain.objects.bulk_update([domain], ["name"])

        def by_the_check(domain):
            domain.name = "https://Bank.example.com/"
            with dns({"bank.example.com": RIGHT}):
                self.assertFalse(domain.check_dns())
            self.assertEqual([p["code"] for p in domain.problems], ["proof_missing"])

        for rename in (by_saving, by_one_field, by_an_old_copy, by_update, by_bulk_update, by_the_check):
            with self.subTest(rename.__name__):
                domain = self.connect(self.add(self.sami))
                self.assertEqual(ShopDomain.objects.serving("shop.example.com"), domain)
                rename(domain)
                domain.refresh_from_db()
                self.assertEqual((domain.name, domain.is_connected), ("bank.example.com", False))
                self.assertIsNone(ShopDomain.objects.serving("bank.example.com"))
                self.assertIsNone(ShopDomain.objects.serving("shop.example.com"))
                domain.delete()
                cache.clear()

    def test_the_old_proof_does_not_bring_the_old_name_back(self):
        domain = self.connect(self.add(self.mona))
        proof = domain.proof
        for name in ("bank.example.com", "shop.example.com"):
            domain.name = name
            domain.save()
        self.assertNotEqual(domain.proof, proof)
        with dns({"shop.example.com": RIGHT, "_verify.shop.example.com": {"TXT": [f'"{proof}"']}}):
            self.assertFalse(domain.check_dns())

    def test_a_name_that_changes_during_the_check_is_not_connected(self):
        domain = self.add(self.mona)
        copy = ShopDomain.objects.get(pk=domain.pk)
        copy.name = "bank.example.com"
        copy.save()
        domain.connected_at = None
        domain._connect(timezone.now())
        self.assertFalse(domain.is_connected)
        self.assertEqual((self.sent, ShopDomain.objects.connected().count()), ([], 0))

    def test_another_spelling_is_the_same_name(self):
        domain = self.connect(self.add(self.mona))
        domain.name = "Shop.Example.com"
        domain.save()
        domain.refresh_from_db()
        self.assertTrue(domain.is_connected)

    def test_the_database_holds_it_once(self):
        self.connect(self.add(self.mona))
        if not connection.features.supports_partial_indexes:
            self.skipTest("this database has no conditional constraints")
        with self.assertRaises(IntegrityError), transaction.atomic():
            ShopDomain.objects.create(shop=self.sami, name="shop.example.com", connected_at=timezone.now())

    def test_the_proof_may_go_later(self):
        domain = self.connect(self.add(self.mona))
        with dns({"shop.example.com": RIGHT}):
            self.assertTrue(domain.check_dns())
        self.assertEqual(domain.problems, [])

    def test_a_domain_that_fails_is_kept_for_a_while(self):
        domain = self.connect(self.add(self.mona))
        with dns({"shop.example.com": {"A": ["198.51.100.7"]}}):
            self.assertTrue(domain.check_dns())
            self.assertTrue(domain.check_dns())
            domain.failing_since -= timedelta(days=15)
            self.assertFalse(domain.check_dns())
        self.assertEqual([name for name, _ in self.sent], ["connected", "failing", "released"])
        self.assertIsNone(ShopDomain.objects.serving("shop.example.com"))

    def test_a_domain_that_comes_back(self):
        domain = self.connect(self.add(self.mona))
        with dns():
            domain.check_dns()
        self.assertIsNotNone(domain.failing_since)
        with dns({"shop.example.com": RIGHT}):
            domain.check_dns()
        self.assertIsNone(domain.failing_since)

    def test_finding_it_as_people_type_it(self):
        domain = self.add(self.mona, "متجر.com")
        self.assertEqual(ShopDomain.objects.get(name="https://متجر.com/"), domain)
        self.assertEqual(str(domain), "متجر.com")


class Serving(Domains):
    def test_each_host_gets_its_own_shop(self):
        self.assertEqual(self.client.get("/", headers={"host": "shop.example.com"}).status_code, 404)
        self.connect(self.add(self.mona))
        for host in ("shop.example.com", "SHOP.example.com:443", "shop.example.com."):
            with self.subTest(host):
                self.assertContains(self.client.get("/", headers={"host": host}), "Mona's shop")

    def test_your_own_names_pass(self):
        for host in ("saas-example.com", "www.saas-example.com:8000"):
            self.assertContains(self.client.get("/", headers={"host": host}), "our own site, None")
        self.assertEqual(self.client.get("/", headers={"host": "192.0.2.1"}).status_code, 404)

    def test_customers_do_not_reach_your_admin(self):
        self.connect(self.add(self.mona))
        self.assertEqual(self.client.get("/admin/", headers={"host": "shop.example.com"}).status_code, 404)
        self.assertEqual(self.client.get("/admin/", headers={"host": "saas-example.com"}).status_code, 302)

    def test_caddy_gets_a_yes_only_for_connected_domains(self):
        def ask(name):
            return self.client.get("/caddy/ask", {"domain": name}, headers={"host": "saas-example.com"}).status_code

        domain = self.add(self.mona)
        self.assertEqual((ask("shop.example.com"), ask("")), (404, 404))
        self.connect(domain)
        self.assertEqual(ask("shop.example.com"), 200)
        domain.delete()
        self.assertEqual(ask("shop.example.com"), 404)

    def test_visits_are_remembered(self):
        self.connect(self.add(self.mona))
        ShopDomain.objects.serving("shop.example.com")
        with self.assertNumQueries(1):
            ShopDomain.objects.serving("shop.example.com")
        ShopDomain.objects.serving("unknown.example.com")
        with self.assertNumQueries(0):
            ShopDomain.objects.serving("unknown.example.com")


class Command(Domains):
    def run_it(self, **options):
        out, err = StringIO(), StringIO()
        call_command("check_customer_domains", stdout=out, stderr=err, **options)
        return out.getvalue(), err.getvalue()

    def test_waiting_domains_and_old_ones(self):
        domain = self.add(self.mona)
        left = self.add(self.sami, "left.example.com")
        ShopDomain.objects.filter(pk=left.pk).update(created_at=timezone.now() - timedelta(days=31))
        with self.proved(domain) as fetch:
            self.assertEqual(self.run_it(), ("shop.example.com: connected\n", ""))
            self.assertFalse(any("left.example.com" in url for url in fetch.asked))
            fetch.asked.clear()
            self.assertEqual(self.run_it(), ("", ""))
            self.assertEqual(fetch.asked, [])

    def test_the_dns_is_silent(self):
        self.add(self.mona)
        with dns(down=["cloudflare-dns.com", "dns.google"]):
            out, err = self.run_it()
        self.assertEqual(out, "")
        self.assertIn("DNS did not answer for", err)


class Admin(Domains):
    def setUp(self):
        super().setUp()
        self.client.force_login(User.objects.create_superuser("admin"))
        self.domain = self.add(self.mona)

    def get(self, path):
        return self.client.get(path, headers={"host": "saas-example.com"})

    def test_the_list_the_page_and_the_action(self):
        chosen = {"action": "check_now", "_selected_action": [self.domain.pk]}
        path = "/admin/shop/shopdomain/"
        with dns():
            answer = self.client.post(path, chosen, headers={"host": "saas-example.com"}, follow=True)
        self.assertContains(answer, "has no record yet")
        page = self.get(f"{path}{self.domain.pk}/change/")
        self.assertContains(page, self.domain.proof)
        self.assertContains(page, "customers.saas-example.com")
        with self.proved(self.domain):
            answer = self.client.post(path, chosen, headers={"host": "saas-example.com"}, follow=True)
        self.assertContains(answer, "Connected: shop.example.com")
        with dns(down=["cloudflare-dns.com", "dns.google"]):
            answer = self.client.post(path, chosen, headers={"host": "saas-example.com"}, follow=True)
        self.assertContains(answer, "The DNS did not answer")


class Settings(TestCase):
    def ids(self, **settings):
        with override_settings(**settings):
            return sorted(m.id for m in run_checks() if m.id.startswith("customer_domains."))

    def test_the_example_is_fine(self):
        self.assertEqual(self.ids(), [])

    def test_mistakes_are_named(self):
        self.assertEqual(self.ids(CUSTOMER_DOMAINS={}), [f"customer_domains.E00{n}" for n in (2, 3, 4)])
        good = {"MODEL": "shop.ShopDomain", "TARGET": "customers.saas-example.com", "OWN": "saas-example.com"}
        self.assertEqual(self.ids(CUSTOMER_DOMAINS={**good, "TARGTE": "x"}), ["customer_domains.E001"])
        self.assertEqual(self.ids(CUSTOMER_DOMAINS=good, ALLOWED_HOSTS=["saas-example.com"]), ["customer_domains.W002"])
