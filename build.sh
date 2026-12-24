#!/bin/bash
# Makes dist/warraq.zip: the theme alone, without the demo and the tests
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist; rm -f dist/warraq.zip
zip -q -r -X dist/warraq.zip package.json README.md LICENSE CHANGELOG.md ./*.hbs partials assets locales
echo "dist/warraq.zip: $(du -k dist/warraq.zip | cut -f1) KB"
