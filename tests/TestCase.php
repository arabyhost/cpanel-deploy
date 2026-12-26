<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use Yii;
use yii\console\Application;

abstract class TestCase extends \PHPUnit\Framework\TestCase
{
    protected function setUp(): void
    {
        new Application([
            'id' => 'shops',
            'basePath' => __DIR__,
            'vendorPath' => dirname(__DIR__) . '/vendor',
            'components' => ['cache' => ['class' => 'yii\caching\ArrayCache']],
        ]);
    }

    protected function tearDown(): void
    {
        restore_error_handler();
        restore_exception_handler();
        Yii::$app = null;
    }
}
