<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\Dispatcher;

use Joomla\CMS\Access\Exception\NotAllowed;
use Joomla\CMS\Dispatcher\ComponentDispatcher;

\defined('_JEXEC') or die;

/**
 * The repair reads and writes the whole database, so it is for Super Users only.
 */
class Dispatcher extends ComponentDispatcher
{
    protected $option = 'com_arabyhosttextrepair';

    protected function checkAccess(): void
    {
        if (!$this->app->getIdentity()?->authorise('core.admin')) {
            throw new NotAllowed($this->app->getLanguage()->_('JERROR_ALERTNOAUTHOR'), 403);
        }
    }
}
