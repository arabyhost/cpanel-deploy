#!/bin/bash
# Two Ghosts on this machine with the theme in this folder: Arabic on 2368, English on 2369
set -euo pipefail
cd "$(dirname "$0")/.."
PUBLIC="${PUBLIC:-https://arabyhost.com/demo/ghost-warraq}"
bash build.sh > /dev/null
for site in ar:2368: en:2369:/en; do
  IFS=: read -r lang port under <<< "$site"
  docker rm -f "warraq-$lang" > /dev/null 2>&1 || true
  theme=$(mktemp -d)   # Ghost takes ownership of the folder it is given, so each site gets its own copy
  unzip -q dist/warraq.zip -d "$theme"; chmod 755 "$theme"
  docker run -d --name "warraq-$lang" -p "127.0.0.1:$port:2368" -e NODE_ENV=development -e url="$PUBLIC$under" \
    -e security__staffDeviceVerification=false -e mail__transport=Direct -e privacy__useUpdateCheck=false -e privacy__useGravatar=false \
    -v "$theme:/var/lib/ghost/content/themes/warraq" "ghost:${GHOST:-6}" > /dev/null
done
for lang in ar en; do python3 tests/seed.py "$lang"; done
