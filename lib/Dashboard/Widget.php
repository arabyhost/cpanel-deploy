<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Dashboard;

use OCA\DomainExpiry\AppInfo\Application;
use OCA\DomainExpiry\Db\Domain;
use OCA\DomainExpiry\Service\Domains;
use OCA\DomainExpiry\Service\Words;
use OCP\Dashboard\IAPIWidgetV2;
use OCP\Dashboard\IButtonWidget;
use OCP\Dashboard\IIconWidget;
use OCP\Dashboard\Model\WidgetButton;
use OCP\Dashboard\Model\WidgetItem;
use OCP\Dashboard\Model\WidgetItems;
use OCP\IL10N;
use OCP\IURLGenerator;
use OCP\Util;

/**
 * The nearest dates, on the dashboard.
 */
class Widget implements IAPIWidgetV2, IIconWidget, IButtonWidget {
	public function __construct(
		private readonly Domains $domains,
		private readonly Words $words,
		private readonly IURLGenerator $urls,
		private readonly IL10N $l,
	) {
	}

	#[\Override]
	public function getId(): string {
		return Application::APP_ID;
	}

	#[\Override]
	public function getTitle(): string {
		return $this->l->t('Domain expiry');
	}

	#[\Override]
	public function getOrder(): int {
		return 40;
	}

	#[\Override]
	public function getIconClass(): string {
		return 'icon-domain-expiry';
	}

	#[\Override]
	public function getIconUrl(): string {
		return $this->picture('app-dark');
	}

	#[\Override]
	public function getUrl(): ?string {
		return $this->urls->linkToRouteAbsolute('domain_expiry.page.index');
	}

	#[\Override]
	public function load(): void {
		Util::addStyle(Application::APP_ID, 'dashboard');
	}

	#[\Override]
	public function getItemsV2(string $userId, ?string $since = null, int $limit = 7): WidgetItems {
		$dated = array_filter($this->domains->ofUser($userId), static fn (Domain $domain): bool => $domain->getExpires() !== null);
		$items = array_map(function (Domain $domain): WidgetItem {
			$row = $this->words->row($domain);

			return new WidgetItem($row['name'], $row['trouble'] ?: $row['left'] . ' · ' . Words::date($this->l, $domain->getExpires(), 'medium'), $this->getUrl() ?? '', $this->picture($row['state']), (string)$row['id']);
		}, array_slice($dated, 0, $limit));

		return new WidgetItems($items, $items === [] ? $this->l->t('Add the domains you pay for, and their dates appear here.') : '');
	}

	#[\Override]
	public function getWidgetButtons(string $userId): array {
		return [new WidgetButton(WidgetButton::TYPE_MORE, $this->getUrl() ?? '', $this->l->t('All domains'))];
	}

	private function picture(string $name): string {
		return $this->urls->getAbsoluteURL($this->urls->imagePath(Application::APP_ID, $name . '.svg'));
	}
}
