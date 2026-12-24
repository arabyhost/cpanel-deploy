# Warraq · ورّاق

[![Tests](https://github.com/arabyhost/ghost-warraq/actions/workflows/tests.yml/badge.svg)](https://github.com/arabyhost/ghost-warraq/actions/workflows/tests.yml)

A theme for [Ghost](https://ghost.org/), shaped like a page of an Arabic manuscript. Notes stand in the margin beside their line, the page sits in a frame of two lines, and the site ends in a colophon that narrows line by line. It was drawn in Arabic first and reads just as well in English.

**[See it in Arabic](https://arabyhost.com/demo/ghost-warraq/)** · [in English](https://arabyhost.com/demo/ghost-warraq/en/) · [Download](https://github.com/arabyhost/ghost-warraq/releases/latest/download/warraq.zip)

![A post in Arabic: the text in a blue frame and its notes in red in the margin](docs/post-ar.jpg)

## What it does

- **Notes in the margin.** Write a callout in the editor and choose the grey colour. On a wide screen it stands beside its line, on a phone it follows it.
- **Both directions from one stylesheet.** The language of the site turns the page: Arabic, Persian, Urdu, Hebrew and Kurdish (Sorani) run from the right, and the typeface and the height of the lines change too.
- **A catchword** at the foot of each post leads to the next one, and **the colophon** at the foot of the site sets your closing words as a triangle.
- **Gregorian and Hijri dates** from the one date Ghost keeps. The browser does the calendar, so there is nothing to install.
- **Light, dark, or as the reader's device says**, with a choice of ink for the frame: lapis blue, verdigris green, carbon black or your accent colour.
- Members, paid posts, comments, search, recommendations, featured posts, tag and author pages, and every card of the editor.
- Interface texts in Arabic, English and French. Open typefaces (Amiri, Noto Naskh Arabic, Newsreader) served from your own site. Ghost's own font setting works as well.
- 3 KB of JavaScript, no build step. Every page can be read without the script.

Ghost 5 and 6. Each push is tested on both, in Arabic and in English, from a phone's width to a desktop's.

## Install

1. Download [`warraq.zip`](https://github.com/arabyhost/ghost-warraq/releases/latest/download/warraq.zip).
2. In Ghost Admin open **Settings → Design & branding → Change theme → Upload theme**.
3. For Arabic, open **Settings → General → Publication language** and write `ar`.

## Settings

All are under **Settings → Design & branding → Theme**.

| Setting | What it changes |
|---|---|
| Colour scheme | Light, dark, or the reader's device |
| Frame ink | The colour of the frame and the links |
| Hijri dates | On Arabic sites, always, or never |
| Colophon | The closing words. Empty: the site description |
| Subscribe heading, subscribe text | The words above the subscription form |
| Opening | What the home page opens with: the latest post, a title page, or nothing |
| Post list | Two facing pages or one |
| Margin notes | Turn it off to keep grey callouts inside the text |
| Catchword, author, more from topic | Parts of the post page |

## Change it

The theme is plain Handlebars, one stylesheet and one script. Colours, sizes and the width of the margin are the first lines of `assets/css/screen.css`. To add a language, copy `locales/en.json` under its code and translate the right side of each line.

`bash tests/start.sh` starts an Arabic and an English Ghost with the demo posts in Docker, and `bash build.sh` makes the ZIP file.

## بالعربية

قالب لمنصة Ghost شكله من صفحة المخطوط العربي: الحواشي في الهامش بجوار سطرها، والصفحة داخل إطار من خطين، وفي آخر الموقع خاتمة تضيق سطرًا بعد سطر. صُمم بالعربية أولًا، ويعمل بالإنجليزية والفرنسية بالملفات نفسها.

للتركيب: نزّل [`warraq.zip`](https://github.com/arabyhost/ghost-warraq/releases/latest/download/warraq.zip)، ثم ارفعه من **Settings ← Design & branding ← Change theme**، واكتب `ar` في **Publication language**. ولكتابة حاشية أضف بطاقة Callout بعد الفقرة واختر اللون الرمادي.

## Credits

Made by the [ArabyHost](https://arabyhost.com/en/) team in Cairo. MIT licence. The typefaces keep their own licence, the [SIL Open Font License](assets/fonts/OFL.txt). The pictures of the demo are from [The Met's Open Access collection](demo/images/CREDITS.md).

Questions and faults: [open an issue](https://github.com/arabyhost/ghost-warraq/issues) or write to support@arabyhost.com.
