<?php

// The checks of Joomla's own extensions directory (JED Checker), on our package: php directory.php <joomla folder> <zip>
// Leaves with 1 when it finds an error.

const _JEXEC = 1;
define('JPATH_BASE', $argv[1]);
require JPATH_BASE . '/includes/defines.php';
require JPATH_BASE . '/includes/framework.php';

use Joomla\CMS\Factory;
use Joomla\CMS\Language\Text;
use Joomla\Component\Jedchecker\Administrator\Api\CheckerApi;

$container = Factory::getContainer();
$container->alias('session', 'session.cli')
    ->alias('JSession', 'session.cli')
    ->alias(\Joomla\CMS\Session\Session::class, 'session.cli')
    ->alias(\Joomla\Session\Session::class, 'session.cli')
    ->alias(\Joomla\Session\SessionInterface::class, 'session.cli');
Factory::$application = $container->get(\Joomla\Console\Application::class);
require_once JPATH_LIBRARIES . '/namespacemap.php';
$loader = new JNamespacePsr4Map();
$loader->load();
Factory::getApplication()->getLanguage()->load('com_jedchecker', JPATH_ADMINISTRATOR);

$answer = CheckerApi::check($argv[2]);
if (!$answer['success']) {
    exit("The checker could not read the package: {$answer['error']}\n");
}
$errors = 0;
foreach ($answer['rules'] as $rule) {
    $count = $rule['data']['count'] ?? [];
    $errors += (int) ($count['error'] ?? $count['errors'] ?? 0) + ($rule['error'] !== '' ? 1 : 0);
    echo Text::_($rule['title']), ': ', json_encode($count), $rule['error'] !== '' ? "  FAILED: {$rule['error']}" : '', "\n";
    foreach ($rule['data']['issues'] ?? [] as $issue) {
        echo '    ', html_entity_decode(strip_tags(json_encode($issue, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))), "\n";
    }
}
exit($errors ? 1 : 0);
