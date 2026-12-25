<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Db;

use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * @template-extends QBMapper<Domain>
 */
class DomainMapper extends QBMapper {
	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'domain_expiry', Domain::class);
	}

	/** @return Domain[] the nearest date first, and those without a date at the end */
	public function ofUser(string $user): array {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from($this->getTableName())->where($query->expr()->eq('user_id', $query->createNamedParameter($user)));
		$domains = $this->findEntities($query);
		usort($domains, static fn (Domain $a, Domain $b): int => [$a->getExpires() ?? PHP_INT_MAX, $a->getDomain()] <=> [$b->getExpires() ?? PHP_INT_MAX, $b->getDomain()]);

		return $domains;
	}

	/** @throws \OCP\AppFramework\Db\DoesNotExistException when it is not this person's */
	public function one(string $user, int $id): Domain {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from($this->getTableName())
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->eq('user_id', $query->createNamedParameter($user)));

		return $this->findEntity($query);
	}

	/** @return Domain[] every row with this name, whoever watches it */
	public function named(string $name): array {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from($this->getTableName())->where($query->expr()->eq('domain', $query->createNamedParameter($name)));

		return $this->findEntities($query);
	}

	/** @return string[] the names that were read before this time, the oldest first */
	public function readBefore(int $time, int $most): array {
		$query = $this->db->getQueryBuilder();
		$query->select('domain')->from($this->getTableName())
			->where($query->expr()->lt('checked', $query->createNamedParameter($time, IQueryBuilder::PARAM_INT)))
			->groupBy('domain')
			->orderBy($query->func()->min('checked'))
			->setMaxResults($most);
		$result = $query->executeQuery();
		$names = array_column($result->fetchAll(), 'domain');
		$result->closeCursor();

		return $names;
	}

	public function forgetUser(string $user): void {
		$query = $this->db->getQueryBuilder();
		$query->delete($this->getTableName())->where($query->expr()->eq('user_id', $query->createNamedParameter($user)));
		$query->executeStatement();
	}
}
