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
 'controllerMap'=>['domain-expiry'=>['class'=>\ArabyHost\Yii2\Domains\ExpiryController::class,'domains'=>fn()=>['https://www.yiiframework.com/','shop.wikipedia.org','bbc.co.uk','example.com','example.de','example.com.eg']]]]))->run());
P
php /tmp/yii domain-expiry; echo "exit $?"
php /tmp/yii domain-expiry --soon; echo "exit $?"
php /tmp/yii domain-expiry --days=400 example.com,example.org
php /tmp/yii help domain-expiry

cat > /tmp/readme.php <<'P'
<?php
require getcwd().'/vendor/autoload.php'; require getcwd().'/vendor/yiisoft/yii2/Yii.php';
use ArabyHost\Yii2\Domains\{Destination,DomainName,DomainValidator};
new yii\console\Application(['id'=>'x','basePath'=>getcwd().'/tests','vendorPath'=>getcwd().'/vendor']);
foreach (['https://Shop.Example.com/cart','متجر.com','192.0.2.1','shop','printer.local','my shop.com','admin.example-saas.com'] as $t) {
  $m = yii\base\DynamicModel::validateData(['domain'=>$t], [['domain','required'],['domain',DomainValidator::class,'reserved'=>['example-saas.com']]]);
  echo $t,' => ',$m->getFirstError('domain') ?? $m->domain,"\n";
}
echo DomainName::readable('xn--pgbep1f.com'),"\n";
echo json_encode((new Destination('customers.example-saas.com', ['203.0.113.10']))->records('shop.example.com')),"\n";
P
php /tmp/readme.php
