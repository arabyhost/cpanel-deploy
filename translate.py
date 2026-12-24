"""Fills the .po file that makemessages wrote, as a translator would."""
import pathlib
import re

WORDS = {"Phone": "الهاتف", "Quantity": "العدد", "Spice shop": "محل العطارة", "Order": "اطلب"}
PLURAL = ["لا منتجات", "منتج واحد", "منتجان", "%(n)s منتجات", "%(n)s منتجًا", "%(n)s منتج"]
file = pathlib.Path("locale/ar/LC_MESSAGES/django.po")
text = file.read_text(encoding="utf-8")
print(re.findall(r'"Plural-Forms.*(?:\n"[^\n]*)?', text))
for english, arabic in WORDS.items():
    assert f'msgid "{english}"\nmsgstr ""' in text, english
    text = text.replace(f'msgid "{english}"\nmsgstr ""', f'msgid "{english}"\nmsgstr "{arabic}"')
for i, arabic in enumerate(PLURAL):
    assert f'msgstr[{i}] ""' in text, i
    text = text.replace(f'msgstr[{i}] ""', f'msgstr[{i}] "{arabic}"')
file.write_text(text, encoding="utf-8")
print(text)
