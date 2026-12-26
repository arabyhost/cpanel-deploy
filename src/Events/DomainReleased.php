<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Events;

use ArabyHost\CustomerDomains\CustomerDomain;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/** The domain is no longer served. */
final class DomainReleased implements ShouldDispatchAfterCommit
{
    use Dispatchable;
    use SerializesModels;

    public function __construct(public CustomerDomain $domain)
    {
    }
}
