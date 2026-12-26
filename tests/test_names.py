from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from django.utils import translation

from customer_domains.fields import DomainFormField
from customer_domains.names import BadName, clean_name, readable_name


class Names(SimpleTestCase):
    def test_what_customers_paste(self):
        for text in (
            "https://Shop.Example.com/cart?a=1#b",
            "shop.example.com.",
            " SHOP.example.com:8443 ",
            "http://user:pass@shop.example.com/",
            "\u200fshop.example.com\u200e",
        ):
            with self.subTest(text):
                self.assertEqual(clean_name(text), "shop.example.com")

    def test_arabic_names(self):
        self.assertEqual(clean_name("https://متجر.com/"), "xn--pgbep1f.com")
        self.assertEqual(readable_name("xn--pgbep1f.com"), "متجر.com")
        self.assertEqual(readable_name("xn--999999999.com"), "xn--999999999.com")

    def test_what_is_not_a_domain(self):
        for text, code in {
            "": "empty",
            "https://": "empty",
            "192.0.2.1": "address",
            "http://[2001:db8::1]/": "address",
            "shop": "one_label",
            "printer.local": "private",
            "hello world.com": "invalid",
            "-shop.example.com": "invalid",
            "shop..example.com": "invalid",
            "a@b.example.com/": None,
            f"{'a' * 64}.com": "invalid",
            ".".join(["a" * 60] * 5) + ".com": "invalid",
        }.items():
            with self.subTest(text):
                if code is None:
                    self.assertEqual(clean_name(text), "b.example.com")
                    continue
                with self.assertRaises(BadName) as caught:
                    clean_name(text)
                self.assertEqual(caught.exception.code, code)


class FormField(SimpleTestCase):
    def test_gives_the_plain_name(self):
        self.assertEqual(DomainFormField().clean("https://Shop.Example.com/" + "x" * 300), "shop.example.com")
        self.assertEqual(DomainFormField(required=False).clean(""), "")

    def test_refuses_your_own_names(self):
        for name in ("saas-example.com", "admin.saas-example.com", "customers.saas-example.com"):
            with self.subTest(name), self.assertRaises(ValidationError) as caught:
                DomainFormField().clean(name)
            self.assertEqual(caught.exception.code, "reserved")
        self.assertEqual(DomainFormField().clean("notsaas-example.com"), "notsaas-example.com")

    def test_explains_itself_in_arabic(self):
        with translation.override("ar"), self.assertRaises(ValidationError) as caught:
            DomainFormField().clean("shop")
        self.assertEqual(caught.exception.message, "الاسم بلا امتداد. اكتبه كاملًا مثل shop.example.com.")

    def test_reads_left_to_right_on_every_page(self):
        field = DomainFormField()
        self.assertEqual(field.widget_attrs(field.widget)["dir"], "ltr")
        self.assertEqual(field.prepare_value("xn--pgbep1f.com"), "متجر.com")
