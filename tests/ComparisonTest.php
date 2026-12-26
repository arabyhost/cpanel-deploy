<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\Comparison;
use ArabyHost\CustomerDomains\Dns\DnsUnavailable;
use ArabyHost\CustomerDomains\Result;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;

final class ComparisonTest extends TestCase
{
    /**
     * @param array<string, array<string, list<string>>> $records
     */
    private function look(string $name, array $records, string $proof = ''): Result
    {
        $this->zones->set($records);

        return $this->app->make(Comparison::class)->compare($name, $proof);
    }

    public function testASubdomainWithTheRightAlias(): void
    {
        $found = $this->look('shop.example.com', ['shop.example.com' => self::RIGHT]);

        self::assertSame([], $found->problems);
        self::assertSame([['type' => 'CNAME', 'host' => 'shop', 'name' => 'shop.example.com', 'value' => Zones::TARGET, 'ok' => true]], $found->records);
        self::assertSame([], $this->look('shop.example.com', ['shop.example.com' => ['A' => ['203.0.113.10']]])->problems, 'a flattened alias');
    }

    public function testABareDomainGetsTheAddresses(): void
    {
        config(['customer-domains.addresses' => ['203.0.113.10', '2001:DB8:0::1']]);
        $found = $this->look('example.com', ['example.com' => ['A' => ['203.0.113.10']]]);

        self::assertSame([], $found->problems);
        self::assertSame([['A', '@', '203.0.113.10', true], ['AAAA', '@', '2001:db8::1', false]], array_map(
            static fn (array $record): array => [$record['type'], $record['host'], $record['value'], $record['ok']],
            $found->records,
        ));
    }

    public function testABareDomainWithoutFixedAddresses(): void
    {
        config(['customer-domains.addresses' => []]);
        $record = $this->look('example.com', ['example.com' => ['A' => ['203.0.113.10']]])->records[0];

        self::assertSame(['ALIAS', Zones::TARGET, true], [$record['type'], $record['value'], $record['ok']]);
    }

    /**
     * @param array<string, list<string>> $records
     * @param list<string> $seen
     */
    #[DataProvider('wrong')]
    public function testWhatIsWrong(string $code, string $name, array $records, array $seen): void
    {
        self::assertSame([['code' => $code, 'found' => $seen]], $this->look($name, $records === [] ? [] : [$name => $records])->problems);
    }

    /**
     * @return iterable<string, array{string, string, array<string, list<string>>, list<string>}>
     */
    public static function wrong(): iterable
    {
        foreach ([
            ['no_record', 'shop.example.com', [], []],
            ['other_server', 'shop.example.com', ['A' => ['198.51.100.7']], ['198.51.100.7']],
            ['other_server', 'shop.example.com', ['CNAME' => ['old.example.com'], 'A' => ['198.51.100.7']], ['198.51.100.7']],
            ['old_address_left', 'example.com', ['A' => ['203.0.113.10', '198.51.100.7']], ['198.51.100.7']],
            ['behind_cloudflare', 'example.com', ['A' => ['104.21.3.4']], ['104.21.3.4']],
            ['old_ipv6_left', 'example.com', ['A' => ['203.0.113.10'], 'AAAA' => ['2001:db8:ffff::1']], ['2001:db8:ffff::1']],
            ['not_registered', 'nobody.com', [], []],
            ['not_registered', 'shop.nobody.com', [], []],
            ['not_registered', 'shop.nobody.com.eg', [], []],
        ] as $i => $case) {
            yield "$i $case[0]" => $case;
        }
    }

    public function testTheProof(): void
    {
        $shop = ['shop.example.com' => self::RIGHT];
        self::assertSame(['proof_missing'], array_column($this->look('shop.example.com', $shop, 'abcdef')->problems, 'code'));
        foreach (['"other"' => ['proof_differs'], '"abcdef"' => [], 'abcdef' => [], '"abc" "def"' => []] as $text => $codes) {
            $found = $this->look('shop.example.com', [...$shop, '_verify.shop.example.com' => ['TXT' => [$text]]], 'abcdef');
            self::assertSame($codes, array_column($found->problems, 'code'), $text);
            self::assertSame('_verify.shop', $found->records[1]['host']);
        }
    }

    public function testACertificateRefusedByTheParent(): void
    {
        config(['customer-domains.certificate_authority' => 'letsencrypt.org']);
        $records = ['shop.example.com' => self::RIGHT, 'example.com' => ['CAA' => ['0 issue "ca.example; policy=ev"', '0 iodef "mailto:a@example.com"']]];
        $found = $this->look('shop.example.com', $records);
        self::assertSame(['certificate_blocked'], array_column($found->problems, 'code'));
        self::assertSame(['@', '0 issue "letsencrypt.org"'], [$found->records[1]['host'], $found->records[1]['value']]);

        // 0 issue "letsencrypt.org" in the form of RFC 3597
        $records['example.com']['CAA'][] = '\\# 22 00 05 69 73 73 75 65 6c 65 74 73 65 6e 63 72 79 70 74 2e 6f 72 67';
        self::assertSame([], $this->look('shop.example.com', $records)->problems);
    }

    public function testTheSecondResolverAnswersWhenTheFirstDoesNot(): void
    {
        $this->zones->down = ['cloudflare-dns.com'];

        self::assertSame([], $this->look('shop.example.com', ['shop.example.com' => self::RIGHT])->problems);
        self::assertCount(1, array_keys(array_column($this->zones->asked, 0), 'cloudflare-dns.com', true), 'a silent one is waited for once');
    }

    public function testSilenceIsNotAFaultOfTheDomain(): void
    {
        $this->zones->down = ['cloudflare-dns.com', 'dns.google'];
        $this->expectException(DnsUnavailable::class);
        $this->look('shop.example.com', []);
    }

    public function testAForgottenSettingIsNamed(): void
    {
        config(['customer-domains.target' => '', 'customer-domains.addresses' => []]);
        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('customer-domains needs a target, addresses, or both.');
        $this->look('shop.example.com', []);
    }
}
