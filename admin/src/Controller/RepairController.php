<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\Controller;

use ArabyHost\Component\Arabyhosttextrepair\Administrator\Model\RepairModel;
use Joomla\CMS\Language\Text;
use Joomla\CMS\MVC\Controller\BaseController;
use Joomla\CMS\Response\JsonResponse;
use Joomla\CMS\Session\Session;

\defined('_JEXEC') or die;

/**
 * What the page asks for while it works. Each answer comes within a few seconds, so no host cuts it.
 */
class RepairController extends BaseController
{
    public function scan(): void
    {
        $this->answer(fn (RepairModel $model) => $model->scan($this->app->getInput()->post->getInt('table', 0), $this->app->getInput()->post->getInt('row', 0)));
    }

    public function save(): void
    {
        $this->answer(function (RepairModel $model) {
            $batch = $this->app->getInput()->post->getCmd('batch', '');
            $items = json_decode($this->app->getInput()->post->getRaw('items', '[]'), true);

            return $model->repair(
                preg_match('/^[0-9a-f]{16}$/', $batch) ? $batch : bin2hex(random_bytes(8)),
                \array_slice(array_values(array_filter((array) $items, 'is_array')), 0, 100)
            );
        });
    }

    public function undo(): void
    {
        $this->answer(fn (RepairModel $model) => $model->undo($this->app->getInput()->post->getCmd('batch', '')));
    }

    public function forget(): void
    {
        $this->answer(fn (RepairModel $model) => $model->forget($this->app->getInput()->post->getCmd('batch', '')));
    }

    public function finish(): void
    {
        $this->answer(fn (RepairModel $model) => $model->finish());
    }

    private function answer(callable $work): void
    {
        $this->app->setHeader('Content-Type', 'application/json; charset=utf-8', true);
        $this->app->setHeader('Cache-Control', 'no-store', true);

        try {
            if (!Session::checkToken('post')) {
                throw new \RuntimeException(Text::_('JINVALID_TOKEN_NOTICE'), 403);
            }

            $answer = new JsonResponse($work($this->getModel('Repair')));
        } catch (\Throwable $e) {
            $this->app->setHeader('status', $e->getCode() === 403 ? 403 : 500, true);
            $answer = new JsonResponse($e);
        }

        $this->app->sendHeaders();
        echo $answer;
        $this->app->close();
    }
}
