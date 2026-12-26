<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Events;

use ArabyHost\CustomerDomains\CustomerDomain;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/** The domain leads to you and its owner proved it. A good moment for an email to the customer. */
final class DomainConnected implements ShouldDispatchAfterCommit
{
    use Dispatchable;
    use SerializesModels;

    public function __construct(public CustomerDomain $domain)
    {
    }
}
