<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Dns;

/** No resolver answered. It says nothing about the domain. */
final class DnsUnavailable extends \RuntimeException
{
}
