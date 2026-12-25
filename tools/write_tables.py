"""Writes the tables in src/main/resources: capital letters, signs that no name may hold, endings of Arab countries,
and today's public suffix list.

    python3 tools/write_tables.py          # all of them
    python3 tools/write_tables.py list     # only the public suffix list, and its test cases

The first two come from the Unicode data of Python. The endings come from https://arabyhost.com/api/v1/arab-domains.json
"""
import json
import os
import sys
import unicodedata
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MAIN = os.path.join(ROOT, "src/main/resources/com/arabyhost/spark")
TEST = os.path.join(ROOT, "src/test/resources")


def write(folder, name, text):
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print(name, len(text.encode("utf-8")), "bytes")


def fetch(address):
    request = urllib.request.Request(address, headers={"User-Agent": "spark-domain-names tools"})
    with urllib.request.urlopen(request, timeout=30) as answer:
        return answer.read().decode("utf-8")


def capitals():
    """Latin, Greek, Cyrillic, Armenian. A to Z are not in the file."""
    for c in map(chr, [*range(0x80, 0x250), *range(0x370, 0x588), *range(0x1E00, 0x2000)]):
        small = c.lower()
        if small != c and len(small) == 1 and unicodedata.normalize("NFKC", c) == c:
            yield "%s %s" % (c, small)


def signs():
    """Everything that is no letter, no mark and no digit. Two joiners are allowed: Persian needs them."""
    ranges, now = [[0x00, 0x2C], [0x2E, 0x2F], [0x3A, 0x5E], [0x60, 0x60], [0x7B, 0x7F]], None
    for c in range(0x80, 0x110000):
        kind = unicodedata.category(chr(c))
        if kind == "Cn":
            continue  # belongs to nobody yet: goes with its neighbours
        if kind[0] in "LMN" or c in (0x200C, 0x200D):
            now = None
        elif now:
            now[1] = c
        else:
            now = [c, c]
            ranges.append(now)
    return ("%04X-%04X" % tuple(r) for r in ranges)


def endings():
    for row in json.loads(fetch("https://arabyhost.com/api/v1/arab-domains.json"))["data"]:
        yield "%s %s" % (row["tld"], row["country"]["code"])


def main():
    if sys.argv[1:] != ["list"]:
        for name, lines in (("capitals.txt", capitals()), ("signs.txt", signs()), ("arab-endings.txt", endings())):
            write(MAIN, name, "\n".join(lines) + "\n")
    write(MAIN, "public_suffix_list.dat", fetch("https://publicsuffix.org/list/public_suffix_list.dat"))
    write(TEST, "test_psl.txt", fetch("https://raw.githubusercontent.com/publicsuffix/list/main/tests/test_psl.txt"))


if __name__ == "__main__":
    main()
