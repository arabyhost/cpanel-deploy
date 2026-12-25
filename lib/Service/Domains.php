<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Service;

use OCA\DomainExpiry\AppInfo\Application;
use OCA\DomainExpiry\Db\Domain;
use OCA\DomainExpiry\Db\DomainMapper;
use OCA\DomainExpiry\Lookup\Name;
use OCA\DomainExpiry\Lookup\Registry;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception;
use OCP\Notification\IManager;

/**
 * The domains people watch: adding, reading their dates, and reminding before they end.
 */
class Domains {
	public const MOST = 500;

	/** Days before the end. 0 is the reminder of a domain that has ended. */
	public const REMIND = [0, 1, 7, 14, 30];

	private const DAY = 86400;

	public function __construct(
		private readonly DomainMapper $mapper,
		private readonly Registry $registry,
		private readonly IManager $notifications,
		private readonly ITimeFactory $time,
	) {
	}

	/** @return Domain[] */
	public function ofUser(string $user): array {
		return $this->mapper->ofUser($user);
	}

	/**
	 * Adds every domain name in a text. The registries are asked later, one by one.
	 *
	 * @return array{found: int, added: Domain[], full: bool}
	 */
	public function add(string $user, string $text): array {
		$known = array_map(static fn (Domain $domain): string => $domain->getDomain(), $this->mapper->ofUser($user));
		$names = Name::all($text);
		$new = array_diff($names, $known);
		$room = max(0, self::MOST - count($known));
		$added = [];

		foreach (array_slice($new, 0, $room) as $name) {
			$domain = new Domain();
			$domain->setUserId($user);
			$domain->setDomain($name);
			$added[] = $this->mapper->insert($domain);
		}

		return ['found' => count($names), 'added' => $added, 'full' => count($new) > $room];
	}

	/** Asks the registry about one row, for its page. Null when the row is gone: not a domain, or watched already. */
	public function read(string $user, int $id): ?Domain {
		$domain = $this->mapper->one($user, $id);
		$found = $this->registry->read($domain->getDomain());

		return $this->keep($domain, $found);
	}

	/** Asks about the names that nobody asked about for a day. */
	public function readOld(int $most): void {
		foreach ($this->mapper->readBefore($this->time->getTime() - self::DAY, $most) as $name) {
			$found = $this->registry->read($name);

			foreach ($this->mapper->named($name) as $domain) {
				$this->keep($domain, $found);
			}
		}
	}

	public function remove(string $user, int $id): void {
		$domain = $this->mapper->one($user, $id);
		$this->takeBack($domain);
		$this->mapper->delete($domain);
	}

	public function forgetUser(string $user): void {
		$this->mapper->forgetUser($user);
	}

	/** Whole days until the end, 0 on its last day, less when it is over. */
	public function daysLeft(Domain $domain): ?int {
		return $domain->getExpires() === null ? null : (int)floor(($domain->getExpires() - $this->time->getTime()) / self::DAY);
	}

	/** Writes down what a registry said, and reminds when it is time. */
	private function keep(Domain $domain, ?array $found): ?Domain {
		if ($found === null) {
			$this->mapper->delete($domain);
			return null;
		}

		$domain->setChecked($this->time->getTime());

		if ($found['note'] === 'unreachable' && $domain->getExpires() !== null) {
			// The date that is known stays until the registry answers again.
			$this->mapper->update($domain);
			$this->remind($domain);
			return $domain;
		}

		if ($found['expires'] !== $domain->getExpires()) {
			$this->takeBack($domain);
			$domain->setWarned(null);
		}

		// "www.example.com" becomes "example.com", the name that is paid for.
		$domain->setDomain($found['domain'] ?? $domain->getDomain());
		$domain->setExpires($found['expires']);
		$domain->setRegistrar($found['registrar']);
		$domain->setTrouble($found['trouble']);
		$domain->setNote($found['note']);

		try {
			$this->mapper->update($domain);
		} catch (Exception $e) {
			if ($e->getReason() !== Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}

			$this->mapper->delete($domain);
			return null;
		}

		$this->remind($domain);

		return $domain;
	}

	private function remind(Domain $domain): void {
		$left = $this->daysLeft($domain);
		$due = $left === null ? null : current(array_filter(self::REMIND, static fn (int $days): bool => $left < $days || ($left === $days && $days > 0)));

		if ($due === null || $due === false || ($domain->getWarned() !== null && $domain->getWarned() <= $due)) {
			return;
		}

		$this->takeBack($domain);
		$notification = $this->notifications->createNotification();
		$notification->setApp(Application::APP_ID)
			->setUser($domain->getUserId())
			->setDateTime($this->time->getDateTime())
			->setObject('domain', (string)$domain->getId())
			->setSubject('expires', [
				'domain' => $domain->getDomain(),
				'expires' => $domain->getExpires(),
				'registrar' => $domain->getRegistrar(),
			]);
		$this->notifications->notify($notification);
		$domain->setWarned($due);
		$this->mapper->update($domain);
	}

	private function takeBack(Domain $domain): void {
		$notification = $this->notifications->createNotification();
		$notification->setApp(Application::APP_ID)->setUser($domain->getUserId())->setObject('domain', (string)$domain->getId());
		$this->notifications->markProcessed($notification);
	}
}
