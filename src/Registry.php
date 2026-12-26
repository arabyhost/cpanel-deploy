<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

use yii\base\Component;
use yii\caching\CacheInterface;
use yii\di\Instance;

/**
 * Asks a domain's own registry when it expires, over RDAP, the public service that replaced WHOIS.
 *
 * IANA keeps the list that says which registry answers for each ending.
 */
class Registry extends Component
{
    /** The registry publishes no date, or does not speak RDAP: true for many countries. */
    public const UNPUBLISHED = 'unpublished';

    /** The registry does not know this domain. */
    public const UNKNOWN = 'unknown';

    /** Nobody answered. */
    public const SILENT = 'silent';

    public string $list = 'https://data.iana.org/rdap/dns.json';

    /** @var CacheInterface|string|array<string, mixed>|null where the answers are kept; null keeps nothing */
    public CacheInterface|string|array|null $cache = 'cache';

    /** In seconds, for each request. */
    public int $timeout = 10;

    /** @var array<string, string>|null ending => address */
    private ?array $servers = null;

    public function init(): void
    {
        parent::init();
        if ($this->cache !== null) {
            $this->cache = Instance::ensure($this->cache, CacheInterface::class);
        }
    }

    /**
     * Reads the registered domain of a name: `shop.example.co.uk` is read as `example.co.uk`.
     *
     * A date far away is kept for a week and a close one for some hours, so the command can run every day.
     *
     * @param string $name a plain name, as {@see DomainName::clean()} answers it
     *
     * @return array{domain: string|null, expires: int|null, registrar: string|null, note: self::UNPUBLISHED|self::UNKNOWN|self::SILENT|null}
     */
    public function read(string $name): array
    {
        $key = [self::class, $this->list, $name];
        $kept = $this->cache instanceof CacheInterface ? $this->cache->get($key) : false;
        if (is_array($kept)) {
            /** @var array{domain: string|null, expires: int|null, registrar: string|null, note: self::UNPUBLISHED|self::UNKNOWN|self::SILENT|null} $kept */
            return $kept;
        }
        $answer = $this->ask($name);
        if ($this->cache instanceof CacheInterface && $answer['note'] !== self::SILENT) {
            $this->cache->set($key, $answer, ($answer['expires'] ?? 0) > time() + 90 * 86400 ? 7 * 86400 : 6 * 3600);
        }

        return $answer;
    }

    /**
     * @return array{domain: string|null, expires: int|null, registrar: string|null, note: self::UNPUBLISHED|self::UNKNOWN|self::SILENT|null}
     */
    private function ask(string $name): array
    {
        $servers = $this->servers();
        $labels = explode('.', $name);
        $server = $servers[end($labels)] ?? null;
        $nothing = ['domain' => null, 'expires' => null, 'registrar' => null];
        if ($server === null) {
            return $nothing + ['note' => $servers === [] ? self::SILENT : self::UNPUBLISHED];
        }
        $found = $nothing + ['note' => self::UNKNOWN];
        // shop.example.co.uk: first co.uk, which is nobody's domain, then example.co.uk. Some registries answer for co.uk
        // too, without a date, so an answer like that is only taken when no longer name has one.
        for ($take = 2; $take <= min(count($labels), 4); $take++) {
            $domain = implode('.', array_slice($labels, -$take));
            [$status, $body] = $this->get($server . 'domain/' . $domain);
            if (in_array($status, [400, 404, 422], true)) {
                continue;
            }
            if ($status !== 200) {
                return $nothing + ['note' => self::SILENT];
            }
            if (($body['objectClassName'] ?? '') === 'domain') {
                $expires = self::expiry($body);
                $found = ['domain' => $domain, 'expires' => $expires, 'registrar' => self::registrar($body), 'note' => $expires === null ? self::UNPUBLISHED : null];
                if ($expires !== null) {
                    break;
                }
            }
        }

        return $found;
    }

    /**
     * @return array<string, string>
     */
    private function servers(): array
    {
        if ($this->servers !== null) {
            return $this->servers;
        }
        $key = [self::class, $this->list];
        $kept = $this->cache instanceof CacheInterface ? $this->cache->get($key) : false;
        if (is_array($kept) && $kept !== []) {
            /** @var array<string, string> $kept */
            return $this->servers = $kept;
        }
        $this->servers = [];
        $services = $this->get($this->list)[1]['services'] ?? [];
        foreach (is_array($services) ? $services : [] as $service) {
            $endings = is_array($service) && is_array($service[0] ?? null) ? array_filter($service[0], is_string(...)) : [];
            $addresses = is_array($service) && is_array($service[1] ?? null) ? array_filter($service[1], is_string(...)) : [];
            // Some registries list http next to https.
            rsort($addresses);
            foreach ($addresses === [] ? [] : $endings as $ending) {
                $this->servers[strtolower($ending)] = rtrim($addresses[0], '/') . '/';
            }
        }
        if ($this->cache instanceof CacheInterface && $this->servers !== []) {
            $this->cache->set($key, $this->servers, 86400);
        }

        return $this->servers;
    }

    /**
     * @param array<mixed> $body
     */
    private static function expiry(array $body): ?int
    {
        foreach (is_array($body['events'] ?? null) ? $body['events'] : [] as $event) {
            if (is_array($event) && ($event['eventAction'] ?? '') === 'expiration' && is_string($event['eventDate'] ?? null)) {
                return strtotime($event['eventDate']) ?: null;
            }
        }

        return null;
    }

    /**
     * @param array<mixed> $body
     */
    private static function registrar(array $body): ?string
    {
        foreach (is_array($body['entities'] ?? null) ? $body['entities'] : [] as $entity) {
            if (!is_array($entity) || !is_array($entity['roles'] ?? null) || !in_array('registrar', $entity['roles'], true)) {
                continue;
            }
            $card = is_array($entity['vcardArray'] ?? null) ? $entity['vcardArray'][1] ?? [] : [];
            foreach (is_array($card) ? $card : [] as $line) {
                if (is_array($line) && ($line[0] ?? '') === 'fn' && is_string($line[3] ?? null) && trim($line[3]) !== '') {
                    return mb_substr(trim($line[3]), 0, 100);
                }
            }
        }

        return null;
    }

    /**
     * @return array{int, array<mixed>} the status, 0 when nothing answered, and the body
     */
    private function get(string $url): array
    {
        $curl = curl_init($url);
        if ($curl === false) {
            return [0, []];
        }
        curl_setopt_array($curl, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 3,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER => ['Accept: application/rdap+json, application/json'],
            CURLOPT_USERAGENT => 'yii2-domain-tools',
        ]);
        $text = curl_exec($curl);
        $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $body = is_string($text) ? json_decode($text, true) : null;

        return is_array($body) ? [$status, $body] : [$status === 200 ? 0 : $status, []];
    }
}
