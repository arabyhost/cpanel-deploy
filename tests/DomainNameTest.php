<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use ArabyHost\Yii2\Domains\BadName;
use ArabyHost\Yii2\Domains\DomainName;
use PHPUnit\Framework\Attributes\DataProvider;

final class DomainNameTest extends \PHPUnit\Framework\TestCase
{
    #[DataProvider('typed')]
    public function testWhatPeopleType(string $text, string $name): void
    {
        self::assertSame($name, DomainName::clean($text));
    }

    /**
     * @return list<array{string, string}>
     */
    public static function typed(): array
    {
        return [
            ['https://Shop.Example.com/cart?a=1#b', 'shop.example.com'],
            ['shop.example.com.', 'shop.example.com'],
            [' SHOP.example.com:8443 ', 'shop.example.com'],
            ['http://user:pass@shop.example.com/', 'shop.example.com'],
            ["\u{200F}shop.example.com\u{200E}", 'shop.example.com'],
            ['//example.co.uk/x', 'example.co.uk'],
            ['https://متجر.com/', 'xn--pgbep1f.com'],
            ['متجر。com', 'xn--pgbep1f.com'],
            ['موقع.مصر', 'xn--4gbrim.xn--wgbh1c'],
            // Persian writes this name with a joiner, and it is another name without it.
            ["نامه\u{200C}ای.com", 'xn--mgba3gch31f060k.com'],
            ['münchen.de', 'xn--mnchen-3ya.de'],
            ['faß.de', 'xn--fa-hia.de'],
        ];
    }

    #[DataProvider('refused')]
    public function testWhatIsNotADomain(string $text, string $reason): void
    {
        try {
            self::fail(DomainName::clean($text) . ' was accepted.');
        } catch (BadName $e) {
            self::assertSame($reason, $e->reason);
        }
    }

    /**
     * @return list<array{string, string}>
     */
    public static function refused(): array
    {
        return [
            ['', BadName::EMPTY],
            ['https://', BadName::EMPTY],
            ['192.0.2.1', BadName::ADDRESS],
            ['http://192.0.2.1:8080/', BadName::ADDRESS],
            ['http://[2001:db8::1]/', BadName::ADDRESS],
            ['2001:db8::1', BadName::ADDRESS],
            ['shop', BadName::ONE_WORD],
            ['localhost', BadName::ONE_WORD],
            ['printer.local', BadName::PRIVATE],
            ['shop.example', BadName::PRIVATE],
            ['hello world.com', BadName::INVALID],
            ["a.com\nb.com", BadName::INVALID],
            ['-shop.example.com', BadName::INVALID],
            ['shop..example.com', BadName::INVALID],
            ['0x7f.0x1', BadName::INVALID],
            ["\xFF.com", BadName::INVALID],
            [str_repeat('a', 64) . '.com', BadName::INVALID],
            [str_repeat(str_repeat('a', 60) . '.', 5) . 'com', BadName::INVALID],
        ];
    }

    public function testReadingItBack(): void
    {
        self::assertSame('متجر.com', DomainName::readable('xn--pgbep1f.com'));
        self::assertSame('example.com', DomainName::readable('example.com'));
        self::assertSame('xn--999999999.com', DomainName::readable('xn--999999999.com'));
    }

    public function testUnder(): void
    {
        self::assertTrue(DomainName::isUnder('admin.example.com', ['example.org', 'Example.com.']));
        self::assertTrue(DomainName::isUnder('example.com', ['example.com']));
        self::assertFalse(DomainName::isUnder('notexample.com', ['example.com', '']));
    }
}
