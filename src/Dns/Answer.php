<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Dns;

/** What the DNS said about one name and one type. */
final readonly class Answer
{
    /**
     * @param bool $exists whether the name exists at all
     * @param string $zone the zone it lives in, when the answer names one
     * @param list<string> $aliases the names it passes through
     * @param list<string> $values
     */
    public function __construct(public bool $exists = false, public string $zone = '', public array $aliases = [], public array $values = [])
    {
    }
}
