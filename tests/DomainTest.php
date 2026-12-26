<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\CustomerDomain;
use ArabyHost\CustomerDomains\Events\DomainConnected;
use ArabyHost\CustomerDomains\Events\DomainFailing;
use ArabyHost\CustomerDomains\Events\DomainReleased;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Event;

final class DomainTest extends TestCase
{
    /** @var list<array{string, int}> */
    private array $heard = [];

    protected function setUp(): void
    {
        parent::setUp();
        foreach ([DomainConnected::class, DomainFailing::class, DomainReleased::class] as $event) {
            Event::listen($event, function (DomainConnected|DomainFailing|DomainReleased $event): void {
                $this->heard[] = [class_basename($event), $event->domain->id];
            });
        }
    }

    public function testFromTheFirstMessageToConnected(): void
    {
        $domain = $this->add('Mona', 'https://Shop.Example.com/');
        self::assertFalse($domain->checkDns());
        self::assertSame([
            'shop.example.com has no record yet. Add the one below at your DNS provider.',
            'Add the TXT record below, to show that shop.example.com is yours.',
        ], $domain->messages());
        $this->app->setLocale('ar');
        self::assertStringContainsString("\u{2066}shop.example.com\u{2069}", $domain->messages()[0]);

        $this->connected($domain);
        $fresh = $domain->fresh();
        self::assertSame(['shop.example.com', 'shop.example.com', []], [$fresh?->name, $fresh?->connected_name, $fresh?->problems]);
        self::assertSame([['DomainConnected', $domain->id]], $this->heard);
    }

    public function testOnlyTheOneWhoProvesItGetsIt(): void
    {
        [$mona, $thief] = [$this->add('Mona'), $this->add('Thief')];
        $this->prove($mona);

        self::assertFalse($thief->checkDns());
        self::assertTrue($mona->checkDns());
        self::assertSame(['proof_differs'], array_column($thief->problems ?? [], 'code'));
    }

    public function testANewOwnerTakesItOver(): void
    {
        [$old, $new] = [$this->connected($this->add('Mona')), $this->add('Sami')];
        $proof = $old->proof;
        CustomerDomain::serving('shop.example.com');
        $this->connected($new);
        $old->refresh();

        self::assertFalse($old->isConnected());
        self::assertNotSame($proof, $old->proof);
        self::assertTrue($new->is(CustomerDomain::serving('shop.example.com')));
        self::assertSame([['DomainConnected', $old->id], ['DomainReleased', $old->id], ['DomainConnected', $new->id]], $this->heard);
    }

    public function testTheDatabaseHoldsItOnce(): void
    {
        $this->connected($this->add('Mona'));
        $this->expectException(UniqueConstraintViolationException::class);
        $this->add('Sami')->forceFill(['connected_name' => 'shop.example.com'])->save();
    }

    public function testANewNameNeedsANewProof(): void
    {
        $domain = $this->connected($this->add('Thief', 'mine.example.com'));
        CustomerDomain::serving('mine.example.com');
        $this->zones->set(['bank.example.com' => self::RIGHT]);
        $domain->name = 'bank.example.com';

        self::assertFalse($domain->checkDns(), 'the name was not even saved before the check');
        self::assertSame(['proof_missing'], array_column($domain->problems ?? [], 'code'));
        self::assertNull(CustomerDomain::serving('bank.example.com'));
        self::assertNull(CustomerDomain::serving('mine.example.com'));

        $other = $this->connected($this->add('Thief', 'mine.example.com'));
        $other->update(['name' => 'bank.example.com']);
        self::assertFalse($other->refresh()->isConnected());
    }

    public function testTheProofMayGoLater(): void
    {
        $domain = $this->connected($this->add('Mona'));
        $this->zones->set(['shop.example.com' => self::RIGHT]);

        self::assertTrue($domain->checkDns());
        self::assertSame([], $domain->problems);
    }

    public function testADomainThatFailsIsKeptForAWhile(): void
    {
        $domain = $this->connected($this->add('Mona'));
        $this->zones->set(['shop.example.com' => ['A' => ['198.51.100.7']]]);
        self::assertTrue($domain->checkDns());
        $this->travel(13)->days();
        self::assertTrue($domain->checkDns());
        self::assertNotNull(CustomerDomain::serving('shop.example.com'));
        $this->travel(2)->days();
        self::assertFalse($domain->checkDns());

        self::assertSame(['DomainConnected', 'DomainFailing', 'DomainReleased'], array_column($this->heard, 0));
        self::assertNull(CustomerDomain::serving('shop.example.com'));
    }

    public function testADomainThatComesBack(): void
    {
        $domain = $this->connected($this->add('Mona'));
        $this->zones->set([]);
        $domain->checkDns();
        self::assertNotNull($domain->failing_since);
        $this->zones->set(['shop.example.com' => self::RIGHT]);
        $domain->checkDns();
        self::assertNull($domain->refresh()->failing_since);
    }

    public function testADomainDeletedDuringItsCheck(): void
    {
        $domain = $this->add('Mona');
        $this->prove($domain);
        CustomerDomain::query()->delete();

        self::assertFalse($domain->checkDns());
        self::assertSame([], $this->heard);
    }

    public function testAnInternationalName(): void
    {
        $domain = $this->add('Mona', 'متجر.com');

        self::assertSame(['xn--pgbep1f.com', 'متجر.com'], [$domain->name, $domain->readable_name]);
        self::assertSame('Mona', $domain->owner?->getAttribute('title'));
    }

    public function testVisitsAreRemembered(): void
    {
        $this->connected($this->add('Mona'));
        CustomerDomain::serving('shop.example.com');
        CustomerDomain::serving('unknown.example.com');

        $this->expectsDatabaseQueryCount(1);
        CustomerDomain::serving('shop.example.com');
        CustomerDomain::serving('unknown.example.com');
    }
}
