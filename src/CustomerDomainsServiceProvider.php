<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

use ArabyHost\CustomerDomains\Console\CheckCommand;
use ArabyHost\CustomerDomains\Dns\Resolver;
use Illuminate\Http\Request;
use Illuminate\Support\ServiceProvider;

/** Registered by Laravel's package discovery. */
final class CustomerDomainsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__ . '/../config/customer-domains.php', 'customer-domains');
        // One for a whole request, job or command, so that a silent resolver is waited for once.
        $this->app->scoped(Resolver::class);
    }

    public function boot(): void
    {
        $this->loadTranslationsFrom(__DIR__ . '/../lang', 'customer-domains');
        Request::macro('customerDomain', function (): ?CustomerDomain {
            /** @var Request $this */
            $domain = $this->attributes->get(CustomerDomain::class);

            return $domain instanceof CustomerDomain ? $domain : null;
        });
        if ($this->app->runningInConsole()) {
            $this->commands([CheckCommand::class]);
            $this->publishes([__DIR__ . '/../config/customer-domains.php' => $this->app->configPath('customer-domains.php')], 'customer-domains-config');
            $this->publishesMigrations([__DIR__ . '/../database/migrations' => $this->app->databasePath('migrations')], 'customer-domains-migrations');
            $this->publishes([__DIR__ . '/../lang' => $this->app->langPath('vendor/customer-domains')], 'customer-domains-lang');
        }
    }
}
