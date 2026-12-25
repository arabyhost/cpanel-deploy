<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Service;

use OCA\DomainExpiry\Db\Domain;
use OCP\IL10N;

/**
 * What the page, the dashboard and the notifications say about a domain, in the reader's language.
 */
class Words {
	public const SOON = 30;

	public function __construct(
		private readonly Domains $domains,
		private readonly IL10N $l,
	) {
	}

	/** @return array{id: int, name: string, expires: string, left: string, registrar: string, trouble: string, state: string, waiting: bool} */
	public function row(Domain $domain): array {
		$left = $this->domains->daysLeft($domain);

		return [
			'id' => $domain->getId(),
			'name' => self::name($domain->getDomain()),
			'expires' => $domain->getExpires() === null ? '' : self::date($this->l, $domain->getExpires()),
			'left' => $left === null ? $this->note($domain) : self::left($this->l, $left),
			'registrar' => $domain->getRegistrar() ?? '',
			'trouble' => $this->trouble($domain),
			'state' => match (true) {
				$domain->getTrouble() !== null, $left !== null && $left < 7 => 'late',
				$left !== null && $left <= self::SOON => 'soon',
				$left !== null => 'good',
				default => 'none',
			},
			'waiting' => $domain->getChecked() === 0,
		];
	}

	public static function left(IL10N $l, int $days): string {
		return match (true) {
			$days < 0 => $l->t('Expired'),
			$days === 0 => $l->t('Expires today'),
			default => $l->n('%n day left', '%n days left', $days),
		};
	}

	public static function date(IL10N $l, int $time, string $width = 'long'): string {
		return (string)$l->l('date', $time, ['width' => $width]);
	}

	/** The name as people write it: "مثال.com", not "xn--mgbh0fb.com". */
	public static function name(string $domain): string {
		return function_exists('idn_to_utf8') && str_contains($domain, 'xn--') ? (idn_to_utf8($domain) ?: $domain) : $domain;
	}

	private function note(Domain $domain): string {
		return match ($domain->getNote()) {
			'unknown' => $this->l->t('Nobody has registered this domain'),
			'unpublished' => $this->l->t('Its registry does not publish the date'),
			'unreachable' => $this->l->t('Its registry did not answer. It is asked again tomorrow'),
			default => $this->l->t('Reading …'),
		};
	}

	private function trouble(Domain $domain): string {
		return match ($domain->getTrouble()) {
			'hold' => $this->l->t('On hold: its website and email do not work'),
			'redemption' => $this->l->t('Lost after it expired. Its owner can still get it back, at a higher price'),
			'delete' => $this->l->t('Waiting to be deleted. It can no longer be renewed'),
			default => '',
		};
	}
}
