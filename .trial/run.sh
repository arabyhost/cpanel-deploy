set -x
composer validate --strict
composer update --no-interaction --no-progress --with "orchestra/testbench:^$VERSIONS.0" 2>&1 | grep -i 'laravel/framework \|problem\|error\|phpunit/phpunit \|testbench '
vendor/bin/phpunit --display-all-issues; echo "PHPUNIT $?"
vendor/bin/phpstan analyse --no-progress --error-format=raw --memory-limit=1G; echo "PHPSTAN $?"
[ -f README.md ] && php .trial/readme.php README.md; [ -f .trial/table.php ] && php .trial/table.php

[ -f .trial/app.sh ] && bash .trial/app.sh; true
