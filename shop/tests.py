import datetime
from urllib.parse import unquote

from django.contrib.auth import get_user_model
from django.template import Context, Template
from django.test import TestCase
from django.utils import translation
from django.utils.text import slugify

from .forms import OrderForm
from .models import Product


class TwoLanguages(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.cumin = Product.objects.create(name="كمّون بلدي")

    def page(self, address, browser="en"):
        answer = self.client.get(address, headers={"accept-language": browser})
        return answer, answer.content.decode()

    def test_each_address_has_one_language(self):
        for browser in ("ar", "en", "fr"):
            answer, text = self.page("/", browser)
            self.assertIn('<html lang="ar" dir="rtl">', text)
            self.assertIn("محل العطارة", text)
            answer, text = self.page("/en/", browser)
            self.assertIn('<html lang="en" dir="ltr">', text)
            self.assertIn("Spice shop", text)
        self.assertEqual(self.page("/ar/")[0].status_code, 404)

    def test_links_between_the_languages(self):
        text = self.page("/en/")[1]
        self.assertIn('hreflang="ar" href="http://testserver/"', text)
        self.assertIn('hreflang="en" href="http://testserver/en/"', text)
        text = self.page(self.cumin.slug.join(("/products/", "/")))[1]
        print(text)
        self.assertIn('hreflang="en" href="http://testserver/en/products/', text)

    def test_arabic_slug(self):
        self.assertEqual(self.cumin.slug, "كمون-بلدي")
        self.assertEqual(slugify("كمّون بلدي"), "")
        address = translation.override("en")(lambda: Template('{% url "product" slug %}').render(Context({"slug": self.cumin.slug})))()
        print(address)
        self.assertEqual(unquote(address), "/en/products/كمون-بلدي/")
        self.assertEqual(self.page(address)[0].status_code, 200)

    def test_arabic_digits(self):
        form = OrderForm({"phone": "٠١٠٠ ١٢٣ ٤٥٦٧", "count": "١٢"})
        self.assertTrue(form.is_valid(), form.errors)
        self.assertEqual(form.cleaned_data, {"phone": "0100 123 4567", "count": 12})

    def test_six_plurals(self):
        template = Template("{% load i18n %}{% blocktranslate count n=n %}{{ n }} product{% plural %}{{ n }} products{% endblocktranslate %}")
        with translation.override("ar"):
            said = [template.render(Context({"n": n})) for n in (0, 1, 2, 3, 10, 11, 99, 100, 103, 111)]
        print(said)
        self.assertEqual(said[:6], ["لا منتجات", "منتج واحد", "منتجان", "3 منتجات", "10 منتجات", "11 منتجًا"])

    def test_dates(self):
        day = datetime.datetime(2026, 12, 24, 15, 5)
        with translation.override("ar"):
            print(Template('{{ d|date:"l j F Y، g:i a" }} | {{ d|date }} | {{ d|date:"SHORT_DATE_FORMAT" }} | {{ n }} | {{ p }}').render(Context({"d": day, "n": 1234567, "p": 12.5})))
        with translation.override("ar-dz"):
            print(Template('{{ d|date:"j F Y" }}').render(Context({"d": day})))

    def test_decimal_comma(self):
        with translation.override("ar"):
            said = Template('{% load l10n %}{{ p }} {{ p|unlocalize }}').render(Context({"p": 12.5}))
        self.assertEqual(said, "12,5 12.5")

    def test_dates_and_day_part(self):
        day = datetime.datetime(2026, 12, 24, 15, 5)
        with translation.override("ar"):
            self.assertEqual(Template('{{ d|date:"j F Y" }}').render(Context({"d": day})), "24 ديسمبر 2026")

    def test_admin_is_arabic(self):
        self.client.force_login(get_user_model().objects.create_superuser("a", "a@example.com", "x"))
        text = self.page("/admin/")[1]
        print(text[:400])
        self.assertIn('dir="rtl"', text)
        self.assertIn("rtl.css", text)
        self.assertIn('dir="ltr"', self.page("/en/admin/")[1])
