<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/** A small DNS for the tests, in place of the two resolvers. */
final class Zones
{
    public const TARGET = 'customers.saas-example.com';

    private const TYPES = ['A' => 1, 'CNAME' => 5, 'SOA' => 6, 'TXT' => 16, 'AAAA' => 28, 'CAA' => 257];
    private const REGISTERED = ['example.com', 'saas-example.com', 'example.com.eg'];

    /** @var array<string, array<string, list<string>>> */
    public array $records = [];

    /** @var list<string> the hosts of the resolvers that do not answer */
    public array $down = [];

    /** @var list<array{string, string}> what was asked: the resolver and the name */
    public array $asked = [];

    public static function fake(): self
    {
        $zones = new self();
        Http::preventStrayRequests();
        Http::fake(function (Request $request) use ($zones) {
            $host = (string) parse_url($request->url(), PHP_URL_HOST);
            parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $question);
            $zones->asked[] = [$host, $question['name']];
            if (in_array($host, $zones->down, true)) {
                return Http::failedConnection("$host is silent");
            }

            return Http::response((string) json_encode($zones->answer($question['name'], $question['type'])), 200, ['Content-Type' => 'application/dns-json']);
        });

        return $zones;
    }

    /**
     * @param array<string, array<string, list<string>>> $records
     */
    public function set(array $records): self
    {
        $this->records = $records;

        return $this;
    }

    /**
     * @return array<string, mixed>
     */
    private function answer(string $name, string $type): array
    {
        $records = [self::TARGET => ['A' => ['203.0.113.10']], ...$this->records];
        $found = $records[$name] ?? [];
        $answers = [];
        foreach ($found['CNAME'] ?? [] as $to) {
            $answers[] = ['name' => "$name.", 'type' => self::TYPES['CNAME'], 'data' => "$to."];
            foreach ($records[$to][$type] ?? [] as $data) {
                $answers[] = ['name' => "$to.", 'type' => self::TYPES[$type], 'data' => $data];
            }
        }
        foreach ($found[$type] ?? [] as $data) {
            $answers[] = ['name' => "$name.", 'type' => self::TYPES[$type], 'data' => $data];
        }
        $zone = '';
        foreach ([...self::REGISTERED, 'com.eg', 'eg', 'com'] as $candidate) {
            if ($name === $candidate || str_ends_with($name, ".$candidate")) {
                $zone = $candidate;
                break;
            }
        }
        $under = array_filter(array_keys($records), static fn (string $other): bool => str_ends_with($other, ".$name"));
        $soa = ['name' => "$zone.", 'type' => self::TYPES['SOA'], 'data' => 'ns1. host. 1 2 3 4 5'];
        if ($type === 'SOA' && $name === $zone) {
            return ['Status' => 0, 'Answer' => [$soa]];
        }

        return [
            'Status' => $found !== [] || $under !== [] || in_array($name, self::REGISTERED, true) ? 0 : 3,
            'Answer' => $answers,
            'Authority' => $answers === [] ? [$soa] : [],
        ];
    }
}
