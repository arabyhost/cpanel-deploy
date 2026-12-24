# ArabyHost Text Repair

A Joomla component that brings back Arabic text that turned into symbols after a move, an import or an old backup.

`Ø§Ù„Ø³Ù„Ø§Ù…` or `ط§ظ„ط³ظ„ط§ظ…` becomes `السلام` again.

Joomla 5.4 and 6, PHP 8.1 or newer, MySQL or MariaDB. English, Arabic and French.

![Damaged texts, before and after](docs/found.png)

## What it does

1. **Looks** through every table of the site: articles, menus, modules, categories, tags, contacts, and the tables of other extensions. Looking changes nothing.
2. **Shows** each damaged text as it is now and as it will be. The ones it is certain of are already chosen; the others say *Please check this one*.
3. **Repairs** what you choose. Settings that Joomla keeps as JSON are repaired inside, and everything else in them stays as it was.
4. **Keeps** what each text was, so you can undo a repair. A text that somebody edited after the repair is left alone.

It leaves these as they are: texts that are fine, French or Spanish with accents, passwords, and data in PHP's own format, which would not open again after a repair.

## What it cannot do

Some programs drop the letters they do not know and write `?` in their place. A text of only `????` is lost, and has to come from an older backup. Where only some letters are missing, the component shows you what is left and does not choose the text by itself.

## Install

1. Make a backup of the database.
2. Download `com_arabyhosttextrepair-1.0.1.zip` from the [latest release](https://github.com/arabyhost/joomla-text-repair/releases/latest).
3. In Joomla, open **System, Install, Extensions** and upload it.
4. Open **Components, ArabyHost Text Repair** and press **Look for damaged text**. Only a Super User can open it.

When you are done you can remove it: it takes its own table with it. The texts that were kept for undo go too.

Repair the cause as well, or new texts will be damaged the same way. Joomla's own connection uses `utf8mb4`; the damage nearly always comes from an export or an import made with another character set. The [guide](https://arabyhost.com/en/guides/repair-arabic-text-joomla/) shows how to export and import without it.

## Documentation and help

- Guide with pictures: [arabyhost.com/en/guides/repair-arabic-text-joomla](https://arabyhost.com/en/guides/repair-arabic-text-joomla/)
- Questions and faults: [issues](https://github.com/arabyhost/joomla-text-repair/issues) or support@arabyhost.com
- The same repair in JavaScript and Swift: [fix-arabic-text](https://github.com/arabyhost/fix-arabic-text)

## Tests

`php tests/engine.php` compares the repair with 490 answers of the JavaScript library, and `php tests/value.php` checks settings in JSON. The workflow in `.github/workflows/test.yml` installs a new Joomla, damages its database in four ways, repairs it in a browser and compares every text with the original, on Joomla 5.4 and 6 with MySQL and MariaDB.

## License

GNU General Public License version 2 or later, see [LICENSE](LICENSE). Made by [ArabyHost](https://arabyhost.com/en/), and not by the Joomla project.
