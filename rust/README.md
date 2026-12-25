# fix-arabic-text

Arabic text that shows as symbols, or backwards, turned into letters again. It works out what happened to the text, undoes it, and tells you what it was. No dependencies.

| What you see | What happened |
| --- | --- |
| `Ø§Ù„Ø³Ù„Ø§Ù…` | UTF-8 read as Windows-1252: a page with no charset, a latin1 database connection |
| `ط§ظ„ط³ظ„ط§ظ…` | UTF-8 read as Windows-1256: a CSV file opened in Excel on an Arabic Windows |
| `ÇáÓáÇã` | Windows-1256 read as Windows-1252: old subtitles and text files |
| `ÿßŸÑÿ≥ŸÑÿßŸÖ` | UTF-8 read as Mac Roman |
| `╪º┘ä╪│┘ä╪º┘à` | UTF-8 in a Windows command window (CP437, CP850, CP720) |
| `\u0633\u0644`, `&#1587;&#1604;`, `%D8%B3`, `=D8=B3`, `=?utf-8?B?…?=` | JSON, HTML, a link, the source of an e-mail |
| `ﻡﻼﺴﻟﺍ` | Ready-made letter shapes in left-to-right order, as copied from many PDF files |

All of them mean السلام or a part of it. Text that was damaged two or three times over is repaired too, and good text beside the damage stays as it is. Persian, Urdu, Kurdish and Ottoman Turkish are repaired in the same way.

To see what it does with your own text first, paste it in the [Arabic text fixer](https://arabyhost.com/en/tools/fix-arabic-text/), which runs the same engine in the browser.

## Use it

```sh
cargo add fix-arabic-text
```

```rust
use fix_arabic_text::{decode, fix, Step, Table};

let fixed = fix("Ø§Ù„Ø³Ù„Ø§Ù… Ø¹Ù„ÙŠÙƒÙ…");
assert_eq!(fixed.text, "السلام عليكم");
assert_eq!(fixed.steps, [Step::Utf8 { read_as: Table::Win1252 }]);

// A file: UTF-8, UTF-16 or Windows-1256, whichever it is
let bytes = [0xC7, 0xE1, 0xD3, 0xE1, 0xC7, 0xE3];
assert_eq!(fix(&decode(&bytes)).text, "السلام");
```

- `steps` is what had happened, in the order it was undone. Empty means there was nothing to repair.
- `guessed` counts letters whose second byte was missing. The second byte of ف and of ح has no visible symbol, and copying often drops it.
- `lost` counts runs of `???` and `�`. Those letters were never saved, and only a backup has them.

## Command line

```sh
cargo install fix-arabic-text
fix-arabic-text film.srt > film.utf8.srt
fix-arabic-text --bom orders.csv > fixed.csv      # --bom: Excel opens it as UTF-8
```

## How well it works

This is the same engine as the [JavaScript and Swift versions](https://github.com/arabyhost/fix-arabic-text), and the tests compare its answers with the JavaScript ones on 490 texts. That engine repaired 6,116 damaged lines of Arabic web pages like this:

| Damage | Lines that came back exactly |
| --- | --- |
| UTF-8 read as Windows-1252, once or twice | 6,116 of 6,116 |
| UTF-8 read as Mac Roman, CP437 or CP850 | 6,116 of 6,116 |
| UTF-8 read as Windows-1256 | 6,109 of 6,116 |
| Windows-1256 read as Windows-1252 | 6,064 of 6,073 |

Out of 57,029 good lines in Arabic, French and English it changed two, and both quoted a `%d8%a7` link on purpose. ISO-8859-6 is recognised as well, but one short word is not always enough to tell it from Windows-1256.

## When the damage is in a database

Repairing the text on its way out hides the fault and leaves the rows damaged. These guides find the cause and repair the rows: [MariaDB and MySQL](https://arabyhost.com/en/guides/repair-garbled-text-mariadb/), and [the error `Incorrect string value`](https://arabyhost.com/en/errors/mysql-1366-incorrect-string-value/).

## Licence

MIT. Made by [ArabyHost](https://arabyhost.com/en/), Arabic-first web hosting from Cairo.
