<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

/** Where the domains of your customers should lead, and whether one does. */
final class Destination
{
    public const NO_RECORD = 'no_record';
    public const ELSEWHERE = 'elsewhere';
    public const HALF_ELSEWHERE = 'half_elsewhere';

    private readonly string $target;

    /** @var list<string> */
    private readonly array $addresses;

    /**
     * @param string $target the name that customers point a subdomain to, such as customers.example-saas.com
     * @param array<string> $addresses the IP addresses for a domain without a subdomain, which cannot hold a CNAME
     */
    public function __construct(string $target = '', array $addresses = [], private readonly Dns $dns = new SystemDns())
    {
        $this->target = strtolower(rtrim($target, '.'));
        $this->addresses = self::oneForm(array_values($addresses));
        if ($this->target === '' && $this->addresses === []) {
            throw new \InvalidArgumentException('A target, addresses, or both are needed.');
        }
    }

    /**
     * Compares the name's records with yours.
     *
     * @param string $name a plain name, as {@see DomainName::clean()} answers it
     *
     * @return array{problem: self::*|null, found: list<string>} what is wrong, or null, and the addresses that are not
     * yours
     *
     * @throws DnsSilent
     */
    public function check(string $name): array
    {
        if ($this->leadsToTarget($name)) {
            return ['problem' => null, 'found' => []];
        }
        $seen = $this->addressesOf($name);
        if ($seen === []) {
            return ['problem' => self::NO_RECORD, 'found' => []];
        }
        $ours = $this->addresses;
        if ($this->target !== '' && array_diff($seen, $ours) !== []) {
            // Some DNS panels write the addresses of a target instead of its name.
            $ours = [...$ours, ...$this->addressesOf($this->target)];
        }
        $wrong = array_values(array_diff($seen, $ours));

        return ['problem' => match (count($wrong)) {
            0 => null,
            count($seen) => self::ELSEWHERE,
            // An old A record, or a forgotten AAAA record: some visitors still reach the old server.
            default => self::HALF_ELSEWHERE,
        }, 'found' => $wrong];
    }

    /**
     * The records the owner of the name has to have, as most DNS panels ask for them.
     *
     * @return list<array{type: string, host: string, value: string}> host is `@` for the domain itself, or `shop`
     *
     * @throws DnsSilent
     */
    public function records(string $name): array
    {
        $zone = $this->zoneOf($name);
        $host = $name === $zone ? '@' : substr($name, 0, -strlen($zone) - 1);
        if ($this->target !== '' && ($name !== $zone || $this->addresses === [])) {
            // A domain without a subdomain cannot hold a CNAME (RFC 1034). ALIAS is what DNS panels offer instead.
            return [['type' => $name === $zone ? 'ALIAS' : 'CNAME', 'host' => $host, 'value' => $this->target]];
        }

        return array_map(
            static fn (string $ip): array => ['type' => str_contains($ip, ':') ? 'AAAA' : 'A', 'host' => $host, 'value' => $ip],
            $this->addresses,
        );
    }

    private function leadsToTarget(string $name): bool
    {
        for ($at = $name, $steps = 0; $this->target !== '' && $steps < 8; $steps++) {
            $at = $this->dns->ask($at, 'CNAME')[0] ?? null;
            if ($at === null || $at === $this->target) {
                return $at !== null;
            }
        }

        return false;
    }

    /**
     * @return list<string>
     */
    private function addressesOf(string $name): array
    {
        return self::oneForm([...$this->dns->ask($name, 'A'), ...$this->dns->ask($name, 'AAAA')]);
    }

    /** The registered domain, read from the DNS itself, so there is no list of endings to keep up to date. */
    private function zoneOf(string $name): string
    {
        for ($at = $name; substr_count($at, '.') > 0; $at = substr($at, (int) strpos($at, '.') + 1)) {
            if (in_array($at, $this->dns->ask($at, 'SOA'), true)) {
                return $at;
            }
        }

        // Not registered yet. Without the DNS, the last two words are the best guess.
        return implode('.', array_slice(explode('.', $name), -2));
    }

    /**
     * One spelling for an address: 2001:DB8:0::1 and 2001:db8::1 are the same.
     *
     * @param list<string> $addresses
     *
     * @return list<string>
     */
    private static function oneForm(array $addresses): array
    {
        return array_values(array_unique(array_map(static function (string $address): string {
            $packed = @inet_pton($address);

            return $packed === false ? throw new \InvalidArgumentException("$address is not an IP address.") : (string) inet_ntop($packed);
        }, $addresses)));
    }
}
