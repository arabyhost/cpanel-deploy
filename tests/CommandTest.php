<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\CustomerDomain;
use Illuminate\Support\Facades\Artisan;

final class CommandTest extends TestCase
{
    private function check(int $exit = 0): string
    {
        self::assertSame($exit, Artisan::call('customer-domains:check'));

        return Artisan::output();
    }

    public function testWaitingDomainsAndOldOnes(): void
    {
        $left = $this->add('Sami', 'left.example.com');
        $this->travel(31)->days();
        $domain = $this->add('Mona');
        $this->prove($domain);

        self::assertSame("shop.example.com: connected\n", $this->check());
        self::assertNotContains($left->name, array_column($this->zones->asked, 1));
        $this->zones->asked = [];
        self::assertSame('', $this->check());
        self::assertSame([], $this->zones->asked, 'a connected domain is looked at once a day');

        $this->zones->set([]);
        $this->travel(1)->days();
        self::assertSame('', $this->check());
        $this->travel(14)->days();
        self::assertSame("shop.example.com: released\n", $this->check());
    }

    public function testALongWaitIsLookedAtLessOften(): void
    {
        $domain = $this->add('Mona');
        $times = 0;
        $before = null;
        for ($hour = 0; $hour < 48; $hour++) {
            $this->check();
            $now = $domain->refresh()->checked_at?->getTimestamp();
            $times += $now === $before ? 0 : 1;
            $before = $now;
            $this->travel(1)->hours();
        }

        self::assertGreaterThan(24, $times, 'every hour on the first day');
        self::assertLessThan(48, $times);
    }

    public function testMoreDomainsThanOnePage(): void
    {
        for ($i = 0; $i < 120; $i++) {
            $this->add('Mona', "shop$i.nobody.com");
        }
        $this->check();

        self::assertSame(120, CustomerDomain::query()->whereNotNull('checked_at')->count());
        self::assertCount(120, array_unique(array_filter(array_column($this->zones->asked, 1), static fn (string $name): bool => str_starts_with($name, 'shop'))));
        self::assertLessThan(1000, count($this->zones->asked), 'each of them was checked once');
    }

    public function testTheDnsIsSilent(): void
    {
        $domain = $this->add('Mona');
        $this->zones->down = ['cloudflare-dns.com', 'dns.google'];

        self::assertStringContainsString('The DNS did not answer for shop.example.com', $this->check(exit: 1));
        self::assertNull($domain->refresh()->checked_at);
    }
}
