<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\View\Repair;

use Joomla\CMS\Language\Text;
use Joomla\CMS\MVC\View\HtmlView as BaseHtmlView;
use Joomla\CMS\Toolbar\ToolbarHelper;

\defined('_JEXEC') or die;

class HtmlView extends BaseHtmlView
{
    protected bool $supported = true;

    protected array $history = [];

    public function display($tpl = null): void
    {
        $model           = $this->getModel();
        $this->supported = $model->isSupported();
        $this->history   = $model->getHistory();

        ToolbarHelper::title('ArabyHost Text Repair', 'language');

        foreach (['ALL_GOOD', 'BEFORE', 'AFTER', 'PLACE', 'CHOOSE', 'FAILED', 'FOUND', 'FOUND_MORE', 'LOOKING', 'REPAIRED', 'REPAIRING', 'SURE_NOT', 'UNDONE', 'UNDONE_KEPT', 'UNDO_ASK', 'FORGET_ASK', 'NONE_CHOSEN', 'MISSED'] as $text) {
            Text::script('COM_ARABYHOSTTEXTREPAIR_' . $text);
        }

        $this->getDocument()->getWebAssetManager()
            ->useScript('core')
            ->useScript('form.validate')
            ->registerAndUseStyle('com_arabyhosttextrepair.repair', 'com_arabyhosttextrepair/repair.css', ['version' => 'auto'])
            ->registerAndUseScript('com_arabyhosttextrepair.repair', 'com_arabyhosttextrepair/repair.js', ['version' => 'auto'], ['type' => 'module'], ['core']);

        parent::display($tpl);
    }
}
