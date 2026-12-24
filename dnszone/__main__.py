"""Checks DNS zone files.

  dns-zone-check example.com.zone          name one file or several
  dig @ns1.example.com example.com AXFR | dns-zone-check -

Each line of the answer is file:line:column: level: what is wrong. It leaves with 1 when there is an error."""
import sys

from .checks import check
from .parser import ERROR


def main(paths):
    failed = False
    for path in paths:
        if path == "-":
            text = sys.stdin.read()
        else:
            try:
                with open(path, encoding="utf-8") as f:
                    text = f.read()
            except (OSError, UnicodeDecodeError) as e:
                print("%s: %s" % (path, e), file=sys.stderr)
                return 2
        for p in check(text):
            line = text.count("\n", 0, p.start)
            column = p.start - (text.rfind("\n", 0, p.start) + 1)
            print("%s:%d:%d: %s: %s" % (path, line + 1, column + 1, p.level, p.message))
            failed = failed or p.level == ERROR
    return 1 if failed else 0


if __name__ == "__main__":
    if {"-h", "--help"} & set(sys.argv[1:]):
        print(__doc__)
        sys.exit(0)
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1:]))
