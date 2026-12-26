set -x
composer validate --strict
composer update --no-interaction --no-progress --with "orchestra/testbench:^$VERSIONS.0" 2>&1 | grep -i 'laravel/framework \|problem\|error\|phpunit/phpunit \|testbench '
if [ -n "$DB" ]; then export DB_CONNECTION=$DB DB_HOST=127.0.0.1 DB_DATABASE=laravel DB_USERNAME=root DB_PASSWORD=root; fi
vendor/bin/phpunit --display-all-issues; echo "PHPUNIT $? ${DB:-sqlite}"
vendor/bin/phpstan analyse --no-progress --error-format=raw --memory-limit=1G; echo "PHPSTAN $?"
php .trial/readme.php README.md; php .trial/table.php
bash .trial/app.sh; true
