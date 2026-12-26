set -x
composer validate --strict
composer update --no-interaction --no-progress --prefer-stable $VERSIONS 2>&1 | grep -i 'yiisoft/yii2 \|problem\|error\|phpunit/phpunit '
if [ -n "$VERSIONS" ]; then vendor/bin/phpunit; else vendor/bin/phpunit --display-all-issues; fi; echo "PHPUNIT $?"
[ -n "$VERSIONS" ] || { vendor/bin/phpstan analyse --no-progress --error-format=raw; echo "PHPSTAN $?"; }
vendor/bin/phpunit --group network; echo "NETWORK $?"
[ -f README.md ] && php .trial/readme.php README.md
cat > /tmp/yii <<'P'
<?php
error_reporting(E_ALL);
define('YII_DEBUG', true);
require getcwd().'/vendor/autoload.php'; require getcwd().'/vendor/yiisoft/yii2/Yii.php';
exit((new yii\console\Application(['id'=>'shops','basePath'=>getcwd().'/tests','runtimePath'=>'/tmp','vendorPath'=>getcwd().'/vendor','components'=>['cache'=>['class'=>'yii\caching\FileCache']],
 'controllerMap'=>['domain-expiry'=>['class'=>\ArabyHost\Yii2\Domains\ExpiryController::class,'domains'=>fn()=>['https://www.yiiframework.com/','shop.wikipedia.org','bbc.co.uk','example.de','example.com.eg','münchen.info']]]]))->run());
P
php /tmp/yii domain-expiry; echo "exit $?"
php /tmp/yii domain-expiry --soon; echo "exit $?"
php /tmp/yii domain-expiry --days=400 example.com,example.org
php /tmp/yii help domain-expiry
