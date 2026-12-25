<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Notification;

use OCA\DomainExpiry\AppInfo\Application;
use OCA\DomainExpiry\Service\Words;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;
use OCP\Notification\UnknownNotificationException;

class Notifier implements INotifier {
	public function __construct(
		private readonly IFactory $languages,
		private readonly IURLGenerator $urls,
		private readonly ITimeFactory $time,
	) {
	}

	#[\Override]
	public function getID(): string {
		return Application::APP_ID;
	}

	#[\Override]
	public function getName(): string {
		return $this->languages->get(Application::APP_ID)->t('Domain expiry');
	}

	#[\Override]
	public function prepare(INotification $notification, string $languageCode): INotification {
		if ($notification->getApp() !== Application::APP_ID || $notification->getSubject() !== 'expires') {
			throw new UnknownNotificationException();
		}

		$l = $this->languages->get(Application::APP_ID, $languageCode);
		$said = $notification->getSubjectParameters();
		$name = Words::name($said['domain']);
		$date = Words::date($l, $said['expires']);
		$days = (int)floor(($said['expires'] - $this->time->getTime()) / 86400);

		$notification->setParsedSubject(match (true) {
			$days < 0 => $l->t('%s has expired', [$name]),
			$days === 0 => $l->t('%s expires today', [$name]),
			default => $l->n('%1$s expires in %n day', '%1$s expires in %n days', $days, [$name]),
		});
		$notification->setParsedMessage(empty($said['registrar'])
			? $l->t('Its date is %s.', [$date])
			: $l->t('Its date is %1$s. It is renewed at %2$s.', [$date, $said['registrar']]));
		$notification->setLink($this->urls->linkToRouteAbsolute('domain_expiry.page.index'));
		$notification->setIcon($this->urls->getAbsoluteURL($this->urls->imagePath(Application::APP_ID, 'app-dark.svg')));

		return $notification;
	}
}
