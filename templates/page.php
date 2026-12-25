<?php
/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * @var \OCP\IL10N $l
 * @var array{rows: list<array{id: int, name: string, expires: string, left: string, registrar: string, trouble: string, state: string, waiting: bool}>} $_
 */
$row = static function (array $row) use ($l): void { ?>
	<li class="de-row" data-id="<?php p((string)$row['id']); ?>"<?php if ($row['waiting']): ?> data-waiting<?php endif; ?>>
		<span class="de-mark" data-state="<?php p($row['state']); ?>"></span>
		<span class="de-name"><bdi dir="ltr"><?php p($row['name']); ?></bdi><small class="de-registrar"><?php p($row['registrar']); ?></small></span>
		<span class="de-left"><span class="de-days"><?php p($row['left']); ?></span><small class="de-expires"><?php p($row['expires']); ?></small></span>
		<button type="button" class="de-remove icon-delete" aria-label="<?php p($l->t('Remove %s', [$row['name']])); ?>" title="<?php p($l->t('Remove')); ?>"></button>
		<span class="de-trouble"><?php p($row['trouble']); ?></span>
	</li>
<?php };
$blank = ['id' => 0, 'name' => '', 'expires' => '', 'left' => '', 'registrar' => '', 'trouble' => '', 'state' => 'none', 'waiting' => false];
?>
<div id="app-content">
	<main class="de">
		<h2><?php p($l->t('Domain expiry')); ?></h2>
		<p class="de-about"><?php p($l->t('The dates come from the registries, once a day. You are reminded 30, 14, 7 and 1 days before a domain ends.')); ?></p>
		<form id="de-add">
			<label for="de-text"><?php p($l->t('Domains to watch')); ?></label>
			<div class="de-line">
				<textarea id="de-text" name="text" rows="1" dir="ltr" spellcheck="false" autocapitalize="off" placeholder="example.com, example.org"></textarea>
				<button type="submit" class="primary"><?php p($l->t('Add')); ?></button>
			</div>
			<p id="de-answer" role="status"></p>
		</form>
		<ul id="de-list">
			<?php array_map($row, $_['rows']); ?>
		</ul>
		<p id="de-empty"<?php if ($_['rows'] !== []): ?> hidden<?php endif; ?>><?php p($l->t('Nothing here yet. You can paste a whole list at once, even from an email or a spreadsheet.')); ?></p>
		<template id="de-new"><?php $row($blank); ?></template>
	</main>
</div>
