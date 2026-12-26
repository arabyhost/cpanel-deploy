<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use ArabyHost\Yii2\Domains\Destination;
use ArabyHost\Yii2\Domains\Registry;
use ArabyHost\Yii2\Domains\SystemDns;
use PHPUnit\Framework\Attributes\Group;

/** The real DNS and the real registries: vendor/bin/phpunit --group network */
#[Group('network')]
final class NetworkTest extends TestCase
{
    public function testTheResolverOfTheServer(): void
    {
        $dns = new SystemDns();

        self::assertSame(['example.com'], $dns->ask('example.com', 'SOA'));
        self::assertNotSame([], $dns->ask('example.com', 'A'));
        self::assertNotSame([], $dns->ask('example.com', 'AAAA'));
        self::assertNotSame([], $dns->ask('www.github.com', 'CNAME'));
        self::assertSame([], $dns->ask('no-such-name.example.com', 'A'));
    }

    public function testADomainOfTheRealWorld(): void
    {
        self::assertNull((new Destination('github.com'))->check('www.github.com')['problem']);
        self::assertSame(Destination::ELSEWHERE, (new Destination(addresses: ['203.0.113.10']))->check('www.example.com')['problem']);
    }

    public function testTheRealRegistries(): void
    {
        $read = (new Registry())->read('www.example.com');

        self::assertSame('example.com', $read['domain']);
        self::assertGreaterThan(time(), $read['expires']);
        self::assertSame(Registry::UNPUBLISHED, (new Registry())->read('example.eg')['note']);
    }
}
