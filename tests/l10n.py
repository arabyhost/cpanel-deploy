#!/usr/bin/env python3
"""Checks that every sentence of the app has its translations and that they keep the same {places}. With --write, makes the
.js files that the browser reads from the .json files that PHP reads.

    python3 tests/l10n.py [--write]
"""
import json
import pathlib
import re
import sys

APP = pathlib.Path(__file__).resolve().parent.parent
ID = re.search(r"<id>([^<]+)</id>", (APP / "appinfo/info.xml").read_text())[1]
QUOTED = r"'((?:[^'\\]|\\.)*)'"
used = {}
for file in [*APP.glob("lib/**/*.php"), *APP.glob("templates/*.php"), *APP.glob("js/*.js")]:
    text = file.read_text()
    for found in re.findall(rf"->t\({QUOTED}", text) + re.findall(rf"\bt\('{ID}', {QUOTED}", text):
        used[found.replace("\\'", "'")] = file.name
    for one, more in re.findall(rf"->n\({QUOTED}, {QUOTED}", text):
        used[f"_{one}_::_{more}_"] = file.name
bad = 0
for path in sorted(APP.glob("l10n/*.json")):
    words = json.loads(path.read_text())["translations"]
    places = lambda s: sorted(set(re.findall(r"%(?:\d\$)?s|\{\w+\}", s)))
    for line in used.keys() - words.keys():
        bad += 1
        print(f"{path.name}: no translation for {line!r} ({used[line]})")
    for line, translation in words.items():
        forms = translation if isinstance(translation, list) else [translation]
        if line not in used or any(places(line) != places(form) for form in forms):
            bad += 1
            print(f"{path.name}: not used, or other places: {line!r}")
    if "--write" in sys.argv:
        plural = json.loads(path.read_text())["pluralForm"]
        body = json.dumps(words, ensure_ascii=False, indent=4)
        path.with_suffix(".js").write_text(f'OC.L10N.register(\n    "{ID}",\n    {body},\n"{plural}");\n')
print(f"{len(used)} sentences, {bad} problems")
sys.exit(bool(bad))
