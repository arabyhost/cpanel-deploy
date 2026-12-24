<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

\defined('_JEXEC') or die;

use Joomla\CMS\Dispatcher\ComponentDispatcherFactoryInterface;
use Joomla\CMS\Extension\ComponentInterface;
use Joomla\CMS\Extension\MVCComponent;
use Joomla\CMS\Extension\Service\Provider\ComponentDispatcherFactory;
use Joomla\CMS\Extension\Service\Provider\MVCFactory;
use Joomla\CMS\MVC\Factory\MVCFactoryInterface;
use Joomla\DI\Container;
use Joomla\DI\ServiceProviderInterface;

return new class () implements ServiceProviderInterface {
    public function register(Container $container): void
    {
        $container->registerServiceProvider(new MVCFactory('\\ArabyHost\\Component\\Arabyhosttextrepair'));
        $container->registerServiceProvider(new ComponentDispatcherFactory('\\ArabyHost\\Component\\Arabyhosttextrepair'));
        $container->set(ComponentInterface::class, function (Container $container) {
            $component = new MVCComponent($container->get(ComponentDispatcherFactoryInterface::class));
            $component->setMVCFactory($container->get(MVCFactoryInterface::class));

            return $component;
        });
    }
};
