<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

class Version1000Date20261225000000 extends SimpleMigrationStep {
	#[\Override]
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('domain_expiry')) {
			return null;
		}

		$table = $schema->createTable('domain_expiry');
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true, 'unsigned' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('domain', Types::STRING, ['notnull' => true, 'length' => 253]);
		$table->addColumn('expires', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('registrar', Types::STRING, ['notnull' => false, 'length' => 100]);
		$table->addColumn('trouble', Types::STRING, ['notnull' => false, 'length' => 16]);
		$table->addColumn('note', Types::STRING, ['notnull' => false, 'length' => 16]);
		$table->addColumn('checked', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		$table->addColumn('warned', Types::INTEGER, ['notnull' => false]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'domain'], 'domain_expiry_user_domain');
		$table->addIndex(['checked'], 'domain_expiry_checked');

		return $schema;
	}
}
