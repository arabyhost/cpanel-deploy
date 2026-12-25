<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\BackgroundJob;

use OCA\DomainExpiry\Service\Domains;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;

/**
 * Reads each date once a day, a few in every hour, so that no registry gets many questions at once.
 */
class ReadDates extends TimedJob {
	private const AN_HOUR = 40;

	public function __construct(
		ITimeFactory $time,
		private readonly Domains $domains,
	) {
		parent::__construct($time);
		$this->setInterval(3600);
	}

	#[\Override]
	protected function run($argument): void {
		$this->domains->readOld(self::AN_HOUR);
	}
}
