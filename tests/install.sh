#!/bin/bash
# A new Joomla in /tmp/site with the extension and the Arabic language, on http://127.0.0.1:8080
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p /tmp/site /tmp/shots
curl -sSfL "https://github.com/joomla/joomla-cms/releases/download/$1/Joomla_$1-Stable-Full_Package.zip" -o /tmp/joomla.zip
unzip -q /tmp/joomla.zip -d /tmp/site
cd /tmp/site
php installation/joomla.php install -n --site-name="Nile Oud" --admin-user="Nour Adel" --admin-username=nour --admin-password=for-tests-only-1 \
  --admin-email=nour@example.com --db-type=mysqli --db-host=127.0.0.1 --db-user=root --db-pass=root --db-name=joomla --db-prefix=j_ --db-encryption=0 --public-folder=
php cli/joomla.php config:set mailonline=false error_reporting=maximum offset=Africa/Cairo
php cli/joomla.php extension:install --path="$(ls "$here"/com_arabyhosttextrepair-*.zip)"
details=$(curl -sSf "https://update.joomla.org/language/details${1%%.*}/ar-AA_details.xml" | grep -oE 'https://downloads[^<]+zip' | head -1)
curl -sSfL "$details" -o /tmp/arabic.zip
php cli/joomla.php extension:install --path=/tmp/arabic.zip
PHP_CLI_SERVER_WORKERS=4 php -d display_errors=1 -S 127.0.0.1:8080 -t /tmp/site > /tmp/web.log 2>&1 &
sleep 2
curl -sSf -o /dev/null http://127.0.0.1:8080/
