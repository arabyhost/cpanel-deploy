<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Controller;

use OCA\DomainExpiry\AppInfo\Application;
use OCA\DomainExpiry\Service\Domains;
use OCA\DomainExpiry\Service\Words;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IL10N;
use OCP\IRequest;
use OCP\Util;

/**
 * A person's own list. Everything here works on the domains of the person who is signed in.
 */
class PageController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private readonly Domains $domains,
		private readonly Words $words,
		private readonly IL10N $l,
		private readonly ?string $userId,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/')]
	public function index(): TemplateResponse {
		Util::addScript(Application::APP_ID, 'page');
		Util::addStyle(Application::APP_ID, 'page');

		return new TemplateResponse($this->appName, 'page', ['rows' => array_map($this->words->row(...), $this->domains->ofUser((string)$this->userId))]);
	}

	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/domains')]
	public function add(string $text): DataResponse {
		$done = $this->domains->add((string)$this->userId, $text);

		return new DataResponse([
			'rows' => array_map($this->words->row(...), $done['added']),
			'text' => match (true) {
				$done['found'] === 0 => $this->l->t('There is no domain name in that. Write it like example.com.'),
				$done['full'] => $this->l->t('The list is full. It takes %s domains.', [Domains::MOST]),
				$done['added'] === [] => $this->l->t('It is in the list already.'),
				default => '',
			},
		]);
	}

	/** Asks the registry now. The page calls it once for each new row. */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 600, period: 3600)]
	#[FrontpageRoute(verb: 'POST', url: '/domains/{id}/read')]
	public function read(int $id): DataResponse {
		try {
			$domain = $this->domains->read((string)$this->userId, $id);
		} catch (DoesNotExistException) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		return new DataResponse(['row' => $domain === null ? null : $this->words->row($domain)]);
	}

	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/domains/{id}')]
	public function remove(int $id): DataResponse {
		try {
			$this->domains->remove((string)$this->userId, $id);
		} catch (DoesNotExistException) {
			return new DataResponse([], Http::STATUS_NOT_FOUND);
		}

		return new DataResponse([]);
	}
}
