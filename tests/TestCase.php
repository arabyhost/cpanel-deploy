<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\CustomerDomain;
use ArabyHost\CustomerDomains\CustomerDomainsServiceProvider;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;

abstract class TestCase extends \Orchestra\Testbench\TestCase
{
    use RefreshDatabase;

    protected const RIGHT = ['CNAME' => [Zones::TARGET]];

    protected Zones $zones;

    protected function getPackageProviders($app): array
    {
        return [CustomerDomainsServiceProvider::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set([
            'customer-domains.target' => Zones::TARGET,
            'customer-domains.addresses' => ['203.0.113.10'],
            'customer-domains.own' => ['saas-example.com'],
        ]);
    }

    protected function defineDatabaseMigrations(): void
    {
        $this->loadMigrationsFrom(__DIR__ . '/../database/migrations');
        if (! Schema::hasTable('shops')) {
            Schema::create('shops', static function (Blueprint $table): void {
                $table->id();
                $table->string('title');
            });
        }
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->zones = Zones::fake();
    }

    protected function add(string $title, string $name = 'shop.example.com'): CustomerDomain
    {
        return Shop::firstOrCreate(['title' => $title])->customerDomains()->create(['name' => $name]);
    }

    /** The DNS of somebody who added every record. */
    protected function prove(CustomerDomain ...$domains): void
    {
        $this->zones->set([
            $domains[0]->name => self::RIGHT,
            "_verify.{$domains[0]->name}" => ['TXT' => array_map(static fn (CustomerDomain $domain): string => "\"$domain->proof\"", array_values($domains))],
        ]);
    }

    protected function connected(CustomerDomain $domain): CustomerDomain
    {
        $this->prove($domain);
        self::assertTrue($domain->checkDns());

        return $domain;
    }
}
