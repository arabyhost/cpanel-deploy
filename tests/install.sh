#!/bin/bash
# A new Joomla in /srv/site with the extension and the Arabic language, on http://127.0.0.1:8080
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
sudo mkdir -p /srv/site
sudo chown "$USER" /srv/site
mkdir -p /tmp/shots
curl -sSfL "https://github.com/joomla/joomla-cms/releases/download/$1/Joomla_$1-Stable-Full_Package.zip" -o /tmp/joomla.zip
unzip -q /tmp/joomla.zip -d /srv/site
cd /srv/site
php installation/joomla.php install -n --site-name="Nile Oud" --admin-user="Nour Adel" --admin-username=nour --admin-password=for-tests-only-1 \
  --admin-email=nour@example.com --db-type=mysqli --db-host=127.0.0.1 --db-user=root --db-pass=root --db-name=joomla --db-prefix=j_ --db-encryption=0 --public-folder=
php cli/joomla.php config:set mailonline=false error_reporting=maximum offset=Africa/Cairo
php cli/joomla.php extension:install --path="$(ls "$here"/com_arabyhosttextrepair-*.zip)"
details=$(curl -sSf "https://update.joomla.org/language/details${1%%.*}/ar-AA_details.xml" | grep -oE 'https://downloads[^<]+zip' | head -1)
curl -sSfL "$details" -o /tmp/arabic.zip
php cli/joomla.php extension:install --path=/tmp/arabic.zip
# Apache with PHP-FPM, as on a real host
version=$(php -r 'echo PHP_MAJOR_VERSION . "." . PHP_MINOR_VERSION;')
sudo tee /etc/apache2/sites-available/000-default.conf > /dev/null <<VHOST
Listen 8080
<VirtualHost *:8080>
  DocumentRoot /srv/site
  ErrorLog /var/log/apache2/site.log
  <Directory /srv/site>
    AllowOverride All
    Require all granted
  </Directory>
  <FilesMatch "\.php$">
    SetHandler "proxy:unix:/run/php/php$version-fpm.sock|fcgi://localhost"
  </FilesMatch>
</VirtualHost>
VHOST
printf 'log_errors=On\nerror_reporting=-1\n' | sudo tee "/etc/php/$version/fpm/conf.d/99-tests.ini" > /dev/null
sudo chmod -R a+rwX /srv/site
sudo a2enmod -q proxy_fcgi rewrite
sudo systemctl restart "php$version-fpm" apache2
sudo chmod a+rx /var/log/apache2
sudo chmod a+r /var/log/apache2/site.log
curl -sSf -o /dev/null http://127.0.0.1:8080/
