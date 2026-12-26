<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

use ArabyHost\CustomerDomains\Dns\DnsUnavailable;
use ArabyHost\CustomerDomains\Dns\Resolver;
use LogicException;
use Symfony\Component\HttpFoundation\IpUtils;

/** What is missing between a customer's domain and your server, record by record. */
final readonly class Comparison
{
    /** Zones where people register names. A name that stops here has no owner yet, or no nameservers. */
    private const REGISTRY = '/^(?:(?:ac|biz|co|com|edu|gen|go|gov|gob|gouv|info|me|mil|ne|net|nom|or|org|sch|web)\.[a-z]{2}|[^.]*)$/';

    /** https://www.cloudflare.com/ips-v4 */
    private const CLOUDFLARE = [
        '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
        '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
        '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
    ];

    public function __construct(private Resolver $dns, private Settings $settings)
    {
    }

    /**
     * @param string $name a plain name, as {@see DomainName::clean()} answers it
     * @param string $proof the TXT value to look for, or empty when the domain was proved before
     *
     * @throws DnsUnavailable
     */
    public function compare(string $name, string $proof = ''): Result
    {
        $result = new Result();
        $zone = $this->zoneOf($name);
        if ($zone === '' || (preg_match(self::REGISTRY, $zone) === 1 && ! $this->dns->ask($name, 'A')->exists)) {
            // Nobody can add a record to a domain that is not there yet.
            $result->problem('not_registered');

            return $result;
        }
        $this->whereItLeads($result, $name, $zone);
        if ($proof !== '') {
            $this->proof($result, $name, $zone, $proof);
        }
        $this->certificate($result, $name, $zone);

        return $result;
    }

    private function whereItLeads(Result $result, string $name, string $zone): void
    {
        $target = $this->settings->target();
        $own = self::oneForm($this->settings->names('addresses'));
        if ($target === '' && $own === []) {
            throw new LogicException('customer-domains needs a target, addresses, or both.');
        }
        $a = $this->dns->ask($name, 'A');
        $v4 = self::oneForm($a->values);
        $v6 = self::oneForm($this->dns->ask($name, 'AAAA')->values);
        $aliased = $target !== '' && in_array($target, $a->aliases, true);
        // The target's own addresses count too: some DNS panels flatten an alias into them.
        $ours = $aliased || $target === '' ? $own : [
            ...$own, ...self::oneForm($this->dns->ask($target, 'A')->values), ...self::oneForm($this->dns->ask($target, 'AAAA')->values),
        ];
        $wrong = $aliased ? [] : array_values(array_diff($v4, $ours));
        $wrong6 = $aliased ? [] : array_values(array_diff($v6, $ours));
        $right = $aliased || ($v4 !== [] && $wrong === []);

        $record = static fn (string $type, string $value, bool $ok): array => ['type' => $type, 'host' => self::host($name, $zone), 'name' => $name, 'value' => $value, 'ok' => $ok];
        if ($target !== '' && ($name !== $zone || $own === [])) {
            // A name on its own cannot hold a CNAME (RFC 1034), so without fixed addresses it takes the panel's ALIAS.
            $result->records[] = $record($name === $zone ? 'ALIAS' : 'CNAME', $target, $right && $wrong6 === []);
        } else {
            foreach ($own as $ip) {
                $result->records[] = str_contains($ip, ':') ? $record('AAAA', $ip, in_array($ip, $v6, true)) : $record('A', $ip, in_array($ip, $v4, true));
            }
        }

        if ($v4 === [] && ! $aliased) {
            $result->problem('no_record');
        } elseif ($wrong !== [] && array_filter($wrong, static fn (string $ip): bool => ! IpUtils::checkIp4($ip, self::CLOUDFLARE)) === []) {
            $result->problem('behind_cloudflare', $wrong);
        } elseif ($wrong !== []) {
            $result->problem(count($wrong) < count($v4) ? 'old_address_left' : 'other_server', $wrong);
        }
        // Browsers and certificate authorities try IPv6 first, so one forgotten AAAA keeps sending them to the old server.
        if ($right && $wrong6 !== []) {
            $result->problem('old_ipv6_left', $wrong6);
        }
    }

    private function proof(Result $result, string $name, string $zone, string $proof): void
    {
        $at = ($this->settings->names('proof_label')[0] ?? '_verify') . ".$name";
        $values = $this->dns->ask($at, 'TXT')->values;
        $found = in_array($proof, array_map(trim(...), $values), true);
        $result->records[] = ['type' => 'TXT', 'host' => self::host($at, $zone), 'name' => $at, 'value' => $proof, 'ok' => $found];
        if (! $found) {
            $result->problem($values === [] ? 'proof_missing' : 'proof_differs');
        }
    }

    /** The CAA records of the nearest name that has any decide who may issue a certificate (RFC 8659). */
    private function certificate(Result $result, string $name, string $zone): void
    {
        $authorities = $this->settings->names('certificate_authority');
        if ($authorities === []) {
            return;
        }
        for ($at = $name; ; $at = self::parent($at)) {
            $values = $this->dns->ask($at, 'CAA')->values;
            if ($values !== [] || $at === $zone || ! str_contains($at, '.')) {
                break;
            }
        }
        $issuers = [];
        foreach ($values as $value) {
            if (preg_match('/^\d+\s+issue\s+"?([^";]*)/i', $value, $tag) === 1) {
                $issuers[] = strtolower(trim($tag[1]));
            }
        }
        if ($issuers !== [] && array_intersect($issuers, $authorities) === []) {
            $result->problem('certificate_blocked', $values);
            // Next to the ones that refuse us: a name with a CNAME cannot hold a CAA record of its own.
            $result->records[] = ['type' => 'CAA', 'host' => self::host($at, $zone), 'name' => $at, 'value' => "0 issue \"$authorities[0]\"", 'ok' => false];
        }
    }

    /** The zone a name lives in, read from the DNS itself, so there is no list of endings to keep up to date. */
    private function zoneOf(string $name): string
    {
        for ($at = $name; str_contains($at, '.'); $at = self::parent($at)) {
            $answer = $this->dns->ask($at, 'SOA');
            // Behind an alias the answer is about the alias's target, so ask about the name above it.
            if ($answer->aliases === [] && $answer->zone !== '' && DomainName::isUnder($at, [$answer->zone])) {
                return $answer->zone;
            }
        }

        return '';
    }

    private static function parent(string $name): string
    {
        return substr($name, (int) strpos($name, '.') + 1);
    }

    /** What most DNS panels want in their "host" field. */
    private static function host(string $name, string $zone): string
    {
        return $name === $zone ? '@' : substr($name, 0, -strlen($zone) - 1);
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
        return array_map(static function (string $address): string {
            $packed = @inet_pton($address);

            return $packed === false ? throw new LogicException("$address is not an IP address.") : (string) inet_ntop($packed);
        }, $addresses);
    }
}
