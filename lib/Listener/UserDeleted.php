<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Listener;

use OCA\DomainExpiry\Service\Domains;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\User\Events\UserDeletedEvent;

/** @template-implements IEventListener<UserDeletedEvent> */
class UserDeleted implements IEventListener {
	public function __construct(
		private readonly Domains $domains,
	) {
	}

	#[\Override]
	public function handle(Event $event): void {
		if ($event instanceof UserDeletedEvent) {
			$this->domains->forgetUser($event->getUser()->getUID());
		}
	}
}
