<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Lookup;

use OCP\AppFramework\Services\IAppConfig;
use OCP\Http\Client\IClientService;
use OCP\ICacheFactory;

/**
 * Asks a domain's own registry when it expires, over RDAP, the public service that replaced WHOIS.
 */
class Registry {
	/** The list, kept by IANA, of the registry that answers for each ending. */
	private const LIST = 'https://data.iana.org/rdap/dns.json';
	private const KEEP_LIST = 86400;
	private const TIMEOUT = 10;

	/** What a registry says about a domain that does not work or is about to be lost. The worst comes first. */
	private const TROUBLE = [
		'delete' => ['pending delete'],
		'redemption' => ['redemption period', 'pending restore'],
		'hold' => ['client hold', 'server hold'],
	];

	/** @var array<string, string>|null */
	private ?array $servers = null;

	public function __construct(
		private readonly IClientService $clients,
		private readonly ICacheFactory $caches,
		private readonly IAppConfig $config,
	) {
	}

	/**
	 * The registered domain of a name: "example.co.uk" for "shop.example.co.uk".
	 *
	 * @return array{domain: ?string, expires: ?int, registrar: ?string, trouble: ?string, note: ?string}|null null when
	 *     there is no such ending, as in "index.php"
	 */
	public function read(string $name): ?array {
		$servers = $this->servers();
		$labels = explode('.', $name);
		$ending = end($labels);

		if ($servers === []) {
			return $this->nothing('unreachable');
		}

		if (!isset($servers[$ending])) {
			// Every ending of two letters is a country's, and so are the ones here in other alphabets. Many countries, and
			// .edu, publish nothing over RDAP.
			return preg_match('/^(?:[a-z]{2}|xn--.+|edu|mil)$/', $ending) ? $this->nothing('unpublished') : null;
		}

		$found = $this->nothing('unknown');

		// shop.example.co.uk: first co.uk, which is nobody's domain, then example.co.uk. Some registries answer for co.uk
		// too, without a date, so an answer like that is only taken when no longer name has one.
		for ($take = 2; $take <= min(count($labels), 4); $take++) {
			$domain = implode('.', array_slice($labels, -$take));
			[$status, $answer] = $this->get($servers[$ending] . 'domain/' . $domain);

			if (in_array($status, [400, 404, 422], true)) {
				continue;
			}

			if ($status !== 200) {
				return $this->nothing('unreachable');
			}

			if (($answer['objectClassName'] ?? '') !== 'domain') {
				continue;
			}

			$expires = $this->expiry($answer);
			$found = [
				'domain' => $domain,
				'expires' => $expires,
				'registrar' => $this->registrar($answer),
				'trouble' => $this->trouble($answer),
				'note' => $expires === null ? 'unpublished' : null,
			];

			if ($expires !== null) {
				break;
			}
		}

		return $found;
	}

	private function nothing(string $note): array {
		return ['domain' => null, 'expires' => null, 'registrar' => null, 'trouble' => null, 'note' => $note];
	}

	private function expiry(array $answer): ?int {
		foreach ((array)($answer['events'] ?? []) as $event) {
			if (is_array($event) && ($event['eventAction'] ?? '') === 'expiration') {
				return strtotime((string)($event['eventDate'] ?? '')) ?: null;
			}
		}

		return null;
	}

	private function registrar(array $answer): ?string {
		foreach ((array)($answer['entities'] ?? []) as $entity) {
			if (is_array($entity) && in_array('registrar', (array)($entity['roles'] ?? []), true)) {
				foreach ((array)($entity['vcardArray'][1] ?? []) as $line) {
					if (is_array($line) && ($line[0] ?? '') === 'fn' && is_string($line[3] ?? null) && trim($line[3]) !== '') {
						return mb_substr(trim($line[3]), 0, 100);
					}
				}
			}
		}

		return null;
	}

	private function trouble(array $answer): ?string {
		$status = array_map('strtolower', array_filter((array)($answer['status'] ?? []), 'is_string'));

		foreach (self::TROUBLE as $trouble => $words) {
			if (array_intersect($words, $status) !== []) {
				return $trouble;
			}
		}

		return null;
	}

	/** @return array<string, string> the ending and its registry's address; empty when the list could not be read */
	private function servers(): array {
		if ($this->servers !== null) {
			return $this->servers;
		}

		$cache = $this->caches->createDistributed('domain_expiry');
		$kept = $cache->get('servers');

		if (is_array($kept)) {
			return $this->servers = $kept;
		}

		// Another list is only for tests.
		[$status, $list] = $this->get($this->config->getAppValueString('registries', '', true) ?: self::LIST);
		$this->servers = [];

		foreach ($status === 200 ? (array)($list['services'] ?? []) : [] as $service) {
			$addresses = array_values(array_filter((array)($service[1] ?? []), 'is_string'));
			$secure = array_values(preg_grep('~^https://~', $addresses));
			$address = $secure[0] ?? $addresses[0] ?? null;

			foreach ($address === null ? [] : (array)($service[0] ?? []) as $ending) {
				$this->servers[strtolower((string)$ending)] = rtrim($address, '/') . '/';
			}
		}

		if ($this->servers !== []) {
			$cache->set('servers', $this->servers, self::KEEP_LIST);
		}

		return $this->servers;
	}

	/** @return array{int, array} the status, 0 when nothing answered, and the body */
	private function get(string $address): array {
		try {
			$answer = $this->clients->newClient()->get($address, [
				'headers' => ['Accept' => 'application/rdap+json, application/json'],
				'timeout' => self::TIMEOUT,
				'http_errors' => false,
			]);
		} catch (\Exception) {
			return [0, []];
		}

		$body = json_decode((string)$answer->getBody(), true);

		return [is_array($body) || $answer->getStatusCode() !== 200 ? $answer->getStatusCode() : 0, is_array($body) ? $body : []];
	}
}
