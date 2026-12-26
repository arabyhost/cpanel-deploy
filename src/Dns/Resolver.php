<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Dns;

use ArabyHost\CustomerDomains\Settings;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;

/**
 * DNS over HTTPS, in the JSON form that Cloudflare and Google both speak. It does not remember an old answer the way the
 * server's own resolver may, and `Http::fake()` works on it.
 */
class Resolver
{
    private const TYPES = ['A' => 1, 'CNAME' => 5, 'SOA' => 6, 'TXT' => 16, 'AAAA' => 28, 'CAA' => 257];

    /** @var list<string>|null */
    private ?array $resolvers = null;

    public function __construct(private readonly Factory $http, private readonly Settings $settings)
    {
    }

    /**
     * @param 'A'|'AAAA'|'CAA'|'SOA'|'TXT' $type
     *
     * @throws DnsUnavailable
     */
    public function ask(string $name, string $type): Answer
    {
        $reason = 'there is no resolver in the settings';
        $this->resolvers ??= $this->settings->resolvers();
        foreach ($this->resolvers as $resolver) {
            try {
                $response = $this->http->timeout($this->settings->number('timeout'))->accept('application/dns-json')
                    ->get($resolver, ['name' => $name, 'type' => $type]);
                $reply = $response->successful() ? $response->json() : null;
                $reason = "$resolver answered HTTP {$response->status()}";
            } catch (ConnectionException $e) {
                $reply = null;
                $reason = $e->getMessage();
            }
            // 0 is an answer and 3 means that the name does not exist. Anything else says nothing about the name.
            if (is_array($reply) && in_array($reply['Status'] ?? null, [0, 3], true)) {
                return $this->read($reply, $type);
            }
            // One that is silent now is asked last from here on, so nobody waits for it again and again.
            $this->resolvers = [...array_values(array_diff($this->resolvers, [$resolver])), $resolver];
        }

        throw new DnsUnavailable("The DNS did not answer for $name ($type): $reason");
    }

    /**
     * @param array<mixed> $reply
     */
    private function read(array $reply, string $type): Answer
    {
        $answers = $this->records($reply, 'Answer');
        $zone = '';
        $aliases = $values = [];
        foreach ([...$answers, ...$this->records($reply, 'Authority')] as [$name, $kind]) {
            if ($kind === self::TYPES['SOA']) {
                $zone = self::plain($name);
                break;
            }
        }
        foreach ($answers as [, $kind, $data]) {
            if ($kind === self::TYPES['CNAME']) {
                $aliases[] = self::plain($data);
            } elseif ($kind === self::TYPES[$type]) {
                $values[] = match ($type) {
                    'TXT' => self::text($data),
                    'CAA' => self::caa($data),
                    default => self::plain($data),
                };
            }
        }

        return new Answer($reply['Status'] === 0, $zone, $aliases, $values);
    }

    /**
     * @param array<mixed> $reply
     *
     * @return list<array{string, int, string}> name, type and data
     */
    private function records(array $reply, string $section): array
    {
        $records = [];
        foreach (is_array($reply[$section] ?? null) ? $reply[$section] : [] as $record) {
            if (is_array($record) && is_int($record['type'] ?? null) && is_string($record['data'] ?? null)) {
                $records[] = [is_string($record['name'] ?? null) ? $record['name'] : '', $record['type'], $record['data']];
            }
        }

        return $records;
    }

    private static function plain(string $name): string
    {
        return strtolower(rtrim($name, '.'));
    }

    /** `"abc" "def"` becomes abcdef: a long TXT record travels in pieces. */
    private static function text(string $data): string
    {
        if (! str_starts_with($data, '"')) {
            return $data;
        }
        preg_match_all('/"((?:[^"\\\\]|\\\\.)*)"/s', $data, $pieces);

        return (string) preg_replace('/\\\\(.)/s', '$1', implode('', $pieces[1]));
    }

    /** `\# 22 00 05 69 73 …` (RFC 3597), the way some resolvers write a CAA record, becomes `0 issue "ca.example"`. */
    private static function caa(string $data): string
    {
        if (preg_match('/^\\\\#\s+\d+\s+([0-9a-f\s]+)$/i', $data, $hex) !== 1) {
            return $data;
        }
        $raw = (string) @hex2bin((string) preg_replace('/\s+/', '', $hex[1]));
        $tag = strlen($raw) > 1 ? ord($raw[1]) : 0;

        return $raw === '' ? $data : ord($raw[0]) . ' ' . substr($raw, 2, $tag) . ' "' . substr($raw, 2 + $tag) . '"';
    }
}
