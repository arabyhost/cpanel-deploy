<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use ArabyHost\Yii2\Domains\DomainValidator;
use ArabyHost\Yii2\Domains\PointsHereValidator;
use PHPUnit\Framework\Attributes\DataProvider;
use Yii;
use yii\base\InvalidConfigException;

final class ValidatorsTest extends TestCase
{
    private const TARGET = 'customers.example-saas.com';

    /**
     * @param array<string, array<string, list<string>>>|null $records
     * @param array<string, mixed> $options
     */
    private static function points(string $domain, ?array $records, array $options = []): ?string
    {
        $records = $records === null ? null : $records + [
            self::TARGET => ['A' => ['203.0.113.10']],
            'example.com' => ['SOA' => ['example.com']],
            'example.co.uk' => ['SOA' => ['example.co.uk']],
        ];
        $error = ShopForm::check($domain, [
            [DomainValidator::class],
            [PointsHereValidator::class, 'target' => self::TARGET, 'addresses' => ['203.0.113.10'], 'dns' => new FakeDns($records), ...$options],
        ])->getFirstError('domain');

        return $error;
    }

    public function testThePlainNameIsLeftInTheModel(): void
    {
        $form = ShopForm::check('https://متجر.com/سلة', [[DomainValidator::class]]);
        self::assertSame('xn--pgbep1f.com', $form->domain);
        self::assertFalse($form->hasErrors());

        self::assertSame('Example.com', ShopForm::check('Example.com', [[DomainValidator::class, 'replace' => false]])->domain);
    }

    #[DataProvider('mistakes')]
    public function testEachMistakeHasItsSentence(mixed $typed, string $sentence): void
    {
        $form = ShopForm::check($typed, [[DomainValidator::class, 'reserved' => ['example-saas.com']]]);

        self::assertSame($sentence, $form->getFirstError('domain'));
        self::assertSame($typed, $form->domain, 'what was typed stays in the form');
    }

    /**
     * @return list<array{mixed, string}>
     */
    public static function mistakes(): array
    {
        return [
            ['192.0.2.1', 'This is a server address. Type a domain name, such as shop.example.com.'],
            ['shop', 'The name has no ending. Type it in full, such as shop.example.com.'],
            ['shop.local', 'This name works only inside a private network.'],
            ['my shop.com', 'This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.'],
            [['a'], 'This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.'],
            ['admin.Example-SaaS.com', 'This name belongs to us. Type a domain of your own.'],
        ];
    }

    public function testInArabicAndInYourOwnWords(): void
    {
        self::assertSame('Whole names only.', ShopForm::check('shop', [[DomainValidator::class, 'oneWord' => 'Whole names only.']])->getFirstError('domain'));
        Yii::$app->language = 'ar-EG';
        self::assertSame("الاسم بلا امتداد. اكتبه كاملًا مثل \u{2066}shop.example.com\u{2069}.", ShopForm::check('shop', [[DomainValidator::class]])->getFirstError('domain'));
        self::assertSame(
            "لا يوجد عنوان للاسم \u{2066}shop.example.com\u{2069} بعد. أضف هذا السجل عند مزود الـ DNS: \u{2066}shop CNAME customers.example-saas.com\u{2069}",
            self::points('shop.example.com', []),
        );
    }

    public function testAnEmptyFieldIsLeftToTheRequiredRule(): void
    {
        self::assertFalse(ShopForm::check('', [[DomainValidator::class]])->hasErrors());
    }

    public function testWhatLeadsHere(): void
    {
        $aliased = ['shop.example.com' => ['CNAME' => [self::TARGET]]];
        self::assertNull(self::points('shop.example.com', $aliased));
        // The target's address may change at any moment, so its name is enough.
        self::assertNull(self::points('shop.example.com', $aliased, ['addresses' => []]));
        self::assertNull(self::points('shop.example.com', ['shop.example.com' => ['CNAME' => ['www.example.com']], 'www.example.com' => ['CNAME' => [self::TARGET]]]));
        self::assertNull(self::points('example.com', ['example.com' => ['A' => ['203.0.113.10'], 'SOA' => ['example.com']]]));
        // Some DNS panels write the address of the target in place of its name.
        self::assertNull(self::points('shop.example.com', ['shop.example.com' => ['A' => ['203.0.113.10']]], ['addresses' => []]));
        self::assertNull(self::points('example.com', ['example.com' => ['A' => ['203.0.113.10'], 'AAAA' => ['2001:db8::1']]], ['addresses' => ['203.0.113.10', '2001:DB8:0::1']]));
    }

    public function testTheMissingRecordIsNamed(): void
    {
        self::assertSame(
            'shop.example.com has no address yet. Add this record at your DNS provider: shop CNAME customers.example-saas.com',
            self::points('shop.example.com', []),
        );
        self::assertSame(
            'example.co.uk has no address yet. Add this record at your DNS provider: @ A 203.0.113.10',
            self::points('example.co.uk', []),
        );
        self::assertStringEndsWith('@ ALIAS customers.example-saas.com', (string) self::points('example.com', [], ['addresses' => []]));
        self::assertStringEndsWith('@ A 203.0.113.10, @ AAAA 2001:db8::1', (string) self::points('example.com', [], ['addresses' => ['203.0.113.10', '2001:db8::1']]));
        self::assertStringEndsWith('shop A 203.0.113.10', (string) self::points('shop.example.com', [], ['target' => '']));
        self::assertStringEndsWith('eu.shop CNAME customers.example-saas.com', (string) self::points('eu.shop.example.co.uk', []));
        self::assertStringEndsWith('shop CNAME customers.example-saas.com', (string) self::points('shop.nobody.com', []));
    }

    public function testAnotherServer(): void
    {
        self::assertSame(
            'shop.example.com leads to another server (198.51.100.7). Change its record to: shop CNAME customers.example-saas.com',
            self::points('shop.example.com', ['shop.example.com' => ['A' => ['198.51.100.7']]]),
        );
        self::assertSame(
            'example.com leads to us and to another server at once (198.51.100.7). Delete the old record.',
            self::points('example.com', ['example.com' => ['A' => ['203.0.113.10', '198.51.100.7']]]),
        );
        self::assertSame(
            'متجر.com leads to us and to another server at once (2001:db8:ffff::1). Delete the old record.',
            self::points('متجر.com', ['xn--pgbep1f.com' => ['A' => ['203.0.113.10'], 'AAAA' => ['2001:db8:ffff::1'], 'SOA' => ['xn--pgbep1f.com']]]),
        );
    }

    public function testSilenceIsNotAFaultOfTheDomain(): void
    {
        self::assertSame('The DNS did not answer. Try again in a minute.', self::points('shop.example.com', null));
    }

    public function testAMistakeInTheConfigurationIsNamed(): void
    {
        foreach ([[], ['addresses' => ['our-server']]] as $options) {
            try {
                new PointsHereValidator($options);
                self::fail('Nothing was thrown.');
            } catch (InvalidConfigException $e) {
                self::assertStringStartsWith(PointsHereValidator::class . ': ', $e->getMessage());
            }
        }
    }
}
