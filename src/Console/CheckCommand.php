<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Console;

use ArabyHost\CustomerDomains\CustomerDomain;
use ArabyHost\CustomerDomains\Dns\DnsUnavailable;
use ArabyHost\CustomerDomains\Settings;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;

final class CheckCommand extends Command
{
    protected $signature = 'customer-domains:check
        {--waiting-days=30 : Leave a domain alone when its records are missing for so many days}
        {--connected-hours=24 : Look at a connected domain so often}';

    protected $description = 'Checks the domains that wait for their records, and the connected ones once a day';

    public function handle(Settings $settings): int
    {
        $waiting = now()->subDays((int) $this->option('waiting-days'));
        $connected = now()->subHours((int) $this->option('connected-hours'));
        $domains = $settings->model()::query()
            ->where(static fn (Builder $both) => $both
                ->where(static fn (Builder $query) => $query->whereNull('connected_name')->where('created_at', '>=', $waiting))
                ->orWhere(static fn (Builder $query) => $query->whereNotNull('connected_name')->where('checked_at', '<=', $connected)));
        $silent = 0;
        foreach ($domains->lazyById(100) as $domain) {
            if (! $this->isDue($domain)) {
                continue;
            }
            $before = $domain->isConnected();
            try {
                $after = $domain->checkDns();
            } catch (DnsUnavailable $e) {
                $silent++;
                $this->error($e->getMessage());
                continue;
            }
            if ($after !== $before) {
                $this->line("$domain->name: " . ($after ? 'connected' : 'released'));
            }
        }

        return $silent > 0 ? self::FAILURE : self::SUCCESS;
    }

    /**
     * People add their records within the first hour or days later. So a new domain is looked at each time, one that waits
     * for a day about every hour, and later every six hours.
     */
    private function isDue(CustomerDomain $domain): bool
    {
        if ($domain->isConnected() || $domain->checked_at === null) {
            return true;
        }
        $age = now()->getTimestamp() - $domain->created_at->getTimestamp();

        return now()->getTimestamp() - $domain->checked_at->getTimestamp() >= min(intdiv($age, 24), 6 * 3600);
    }
}
