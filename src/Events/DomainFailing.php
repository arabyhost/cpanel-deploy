<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Events;

use ArabyHost\CustomerDomains\CustomerDomain;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/** A connected domain stopped leading to you. It is still served, until the days of `release_after` have passed. */
final class DomainFailing implements ShouldDispatchAfterCommit
{
    use Dispatchable;
    use SerializesModels;

    public function __construct(public CustomerDomain $domain)
    {
    }
}
