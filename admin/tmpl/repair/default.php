<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

\defined('_JEXEC') or die;

use Joomla\CMS\HTML\HTMLHelper;
use Joomla\CMS\Language\Text;

/** @var \ArabyHost\Component\Arabyhosttextrepair\Administrator\View\Repair\HtmlView $this */

HTMLHelper::_('form.csrf');
$t = static fn (string $key): string => Text::_('COM_ARABYHOSTTEXTREPAIR_' . $key);

?>
<div class="ahtr" id="ahtr">
<?php if (!$this->supported) : ?>
    <div class="alert alert-warning"><?php echo $t('MYSQL_ONLY'); ?></div>
<?php else : ?>
    <section class="card">
        <div class="card-body">
            <h2 class="ahtr-title"><?php echo $t('HEADING'); ?></h2>
            <p class="ahtr-lead"><?php echo $t('INTRO'); ?></p>
            <p class="ahtr-example"><bdi dir="ltr">Ø§Ù„Ø³Ù„Ø§Ù…</bdi> <span class="ahtr-to" aria-hidden="true">→</span> <bdi lang="ar">السلام</bdi></p>
            <p class="ahtr-backup"><span class="icon-database" aria-hidden="true"></span> <?php echo $t('BACKUP'); ?></p>
            <button type="button" class="btn btn-primary" data-do="scan"><span class="icon-search" aria-hidden="true"></span> <?php echo $t('LOOK'); ?></button>
            <div class="ahtr-work" hidden>
                <progress max="1" value="0" aria-describedby="ahtr-state"></progress>
            </div>
            <p id="ahtr-state" class="ahtr-state" role="status" aria-live="polite"></p>
        </div>
    </section>

    <section class="card ahtr-found" hidden>
        <div class="card-body">
            <table class="table">
                <caption class="visually-hidden"><?php echo $t('FOUND_TABLE'); ?></caption>
                <thead>
                    <tr>
                        <td class="w-1"><input type="checkbox" class="form-check-input" data-do="all" aria-label="<?php echo $t('CHOOSE_ALL'); ?>"></td>
                        <th scope="col"><?php echo $t('PLACE'); ?></th>
                        <th scope="col"><?php echo $t('BEFORE'); ?></th>
                        <th scope="col"><?php echo $t('AFTER'); ?></th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
            <p class="ahtr-rest" hidden></p>
            <button type="button" class="btn btn-success" data-do="repair"><span class="icon-check" aria-hidden="true"></span> <?php echo $t('REPAIR'); ?></button>
            <ul class="ahtr-missed text-danger"></ul>
        </div>
    </section>

    <?php if ($this->history) : ?>
    <section class="card">
        <div class="card-body">
            <h2 class="ahtr-title"><?php echo $t('HISTORY'); ?></h2>
            <p><?php echo $t('HISTORY_NOTE'); ?></p>
            <table class="table">
                <caption class="visually-hidden"><?php echo $t('HISTORY'); ?></caption>
                <thead>
                    <tr>
                        <th scope="col"><?php echo Text::_('JDATE'); ?></th>
                        <th scope="col"><?php echo $t('TEXTS'); ?></th>
                        <td></td>
                    </tr>
                </thead>
                <tbody>
                <?php foreach ($this->history as $one) : ?>
                    <tr data-batch="<?php echo $this->escape($one->batch); ?>">
                        <th scope="row"><?php echo HTMLHelper::_('date', $one->changed, Text::_('DATE_FORMAT_LC5')); ?></th>
                        <td><?php echo (int) $one->texts; ?></td>
                        <td class="text-end">
                            <?php if ($one->active) : ?>
                                <button type="button" class="btn btn-sm btn-secondary" data-do="undo"><?php echo $t('UNDO'); ?></button>
                            <?php else : ?>
                                <span class="badge bg-secondary"><?php echo $t('IS_UNDONE'); ?></span>
                            <?php endif; ?>
                            <button type="button" class="btn btn-sm btn-outline-danger" data-do="forget"><?php echo $t('FORGET'); ?></button>
                        </td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>
    </section>
    <?php endif; ?>
<?php endif; ?>
</div>
