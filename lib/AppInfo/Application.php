<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\AppInfo;

use OCA\DomainExpiry\Dashboard\Widget;
use OCA\DomainExpiry\Listener\UserDeleted;
use OCA\DomainExpiry\Notification\Notifier;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\User\Events\UserDeletedEvent;

class Application extends App implements IBootstrap {
	public const APP_ID = 'domain_expiry';

	public function __construct(array $urlParams = []) {
		parent::__construct(self::APP_ID, $urlParams);
	}

	#[\Override]
	public function register(IRegistrationContext $context): void {
		$context->registerDashboardWidget(Widget::class);
		$context->registerNotifierService(Notifier::class);
		$context->registerEventListener(UserDeletedEvent::class, UserDeleted::class);
	}

	#[\Override]
	public function boot(IBootContext $context): void {
	}
}
