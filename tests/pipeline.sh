#!/usr/bin/env bash
# Runs the finished image as a step of a real Woodpecker pipeline, against the stand-in for cPanel.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
mkdir -p "$work/home/public_html"
echo old > "$work/home/public_html/index.html"
echo photo > "$work/home/public_html/photo.jpg"

openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=cpanel.test -addext subjectAltName=DNS:cpanel.test -keyout "$work/key.pem" -out "$work/cert.pem" 2> /dev/null
CGO_ENABLED=0 go build -o "$work/serve" ./internal/standin/serve
docker network create cpanel-deploy
docker run -d --name cpanel --network cpanel-deploy --network-alias cpanel.test --user "$(id -u)" -v "$work:/work" alpine:3 /work/serve :2083 /work/cert.pem /work/key.pem /work/home

# the image, with the stand-in's certificate as the one it trusts
docker build -q -t cpanel-deploy:local .
printf 'FROM cpanel-deploy:local\nCOPY cert.pem /etc/ssl/certs/ca-certificates.crt\n' | docker build -q -t cpanel-deploy:test -f - "$work"

woodpecker-cli exec --network cpanel-deploy tests/pipeline.yml

cd "$work/home"
test "$(cat public_html/index.html)" = new
test "$(cat public_html/assets/app.js)" = app
test "$(cat public_html/photo.jpg)" = photo
test ! -e public_html/assets/app.js.map
test -z "$(ls -A .cpanel-deploy)"
echo 'the pipeline deployed the site'

# the way GitLab CI runs it: a shell in the image, and settings from the environment
mkdir -p "$work/build/dist" && echo gitlab > "$work/build/dist/index.html"
docker run --rm --network cpanel-deploy --entrypoint '' -v "$work/build:/work" -w /work \
  -e CPANEL_HOST=cpanel.test -e CPANEL_USERNAME=demo -e CPANEL_TOKEN=TESTTOKEN -e CPANEL_SOURCE=dist -e CPANEL_TARGET=site cpanel-deploy:test sh -c cpanel-deploy
test "$(cat site/index.html)" = gitlab
echo 'the plain container deployed it too'
