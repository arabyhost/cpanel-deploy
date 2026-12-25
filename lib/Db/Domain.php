<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\DomainExpiry\Db;

use OCP\AppFramework\Db\Entity;
use OCP\DB\Types;

/**
 * A domain that one person watches, and what its registry said last.
 *
 * @method string getUserId()
 * @method void setUserId(string $userId)
 * @method string getDomain()
 * @method void setDomain(string $domain)
 * @method int|null getExpires()
 * @method void setExpires(?int $expires)
 * @method string|null getRegistrar()
 * @method void setRegistrar(?string $registrar)
 * @method string|null getTrouble() "hold", "redemption", "delete" or nothing
 * @method void setTrouble(?string $trouble)
 * @method string|null getNote() why there is no date: "unknown", "unpublished", "unreachable" or nothing
 * @method void setNote(?string $note)
 * @method int getChecked()
 * @method void setChecked(int $checked)
 * @method int|null getWarned() the number of days of the last reminder for this date
 * @method void setWarned(?int $warned)
 */
class Domain extends Entity {
	protected string $userId = '';
	protected string $domain = '';
	protected ?int $expires = null;
	protected ?string $registrar = null;
	protected ?string $trouble = null;
	protected ?string $note = null;
	protected int $checked = 0;
	protected ?int $warned = null;

	public function __construct() {
		foreach (['expires', 'checked', 'warned'] as $number) {
			$this->addType($number, Types::BIGINT);
		}
	}
}
