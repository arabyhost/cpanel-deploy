# fix-arabic-text

Arabic text that shows as symbols, turned into letters again. It works out what happened to the text, undoes it, and can write the SQL that repairs a MySQL or MariaDB column.

```
docker run -i --rm arabyhost/fix-arabic-text < subtitles.srt > fixed.srt
docker run -i --rm arabyhost/fix-arabic-text --bom < customers.csv > for-excel.csv
docker run -i --rm arabyhost/fix-arabic-text --sql wp_posts.post_title < sample.txt
```

| What you see | What happened |
| --- | --- |
| `Ø§Ù„Ø³Ù„Ø§Ù…` | UTF-8 read as Windows-1252: a page with no charset, a latin1 database connection |
| `ط§ظ„ط³ظ„ط§ظ…` | UTF-8 read as Windows-1256: a CSV file opened in Excel on an Arabic Windows |
| `ÇáÓáÇã` | Windows-1256 read as Windows-1252: old subtitles and text files |

All of them mean السلام. Text that was damaged two or three times over is repaired too, and good text beside the damage stays as it is. What it found goes to the error output, so the repaired text can go straight to a file.

- [The same repair in the browser](https://arabyhost.com/en/tools/fix-arabic-text/) ([بالعربية](https://arabyhost.com/tools/fix-arabic-text/))
- [How to repair a whole MariaDB or MySQL database](https://arabyhost.com/en/guides/repair-garbled-text-mariadb/)
- [Source](https://github.com/arabyhost/fix-arabic-text), and [the npm package](https://www.npmjs.com/package/fix-arabic-text)

Take a backup before you change a database.

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. Built every week from [arabyhost/containers](https://github.com/arabyhost/containers), so the base image keeps its security fixes. Also at `ghcr.io/arabyhost/fix-arabic-text`.
