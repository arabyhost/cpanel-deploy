<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

use yii\console\Controller;
use yii\console\widgets\Table;
use yii\di\Instance;

/**
 * Lists when the domains of the application expire, read from their registries.
 *
 * ```php
 * 'controllerMap' => [
 *     'domain-expiry' => [
 *         'class' => \ArabyHost\Yii2\Domains\ExpiryController::class,
 *         'domains' => fn () => Shop::find()->select('domain')->column(),
 *     ],
 * ],
 * ```
 */
class ExpiryController extends Controller
{
    /** @var string[]|\Closure(): iterable<mixed> the domains, or a function that answers them */
    public array|\Closure $domains = [];

    /** @var Registry|string|array<string, mixed> */
    public Registry|string|array $registry = Registry::class;

    /** @var int a domain that expires within so many days is close */
    public $days = 30;

    /** @var bool print the close ones only, and nothing when there are none: for a cron job that sends its output */
    public $soon = false;

    public function options($actionID): array
    {
        return [...parent::options($actionID), 'days', 'soon'];
    }

    /**
     * Lists the domains, the closest date first.
     *
     * @param string[] $names domains to read instead of the application's own, separated by commas
     *
     * @return int 0, or 1 when a domain expires soon or has expired
     */
    public function actionIndex(array $names = []): int
    {
        $registry = Instance::ensure($this->registry, Registry::class);
        $all = $names !== [] ? $names : ($this->domains instanceof \Closure ? ($this->domains)() : $this->domains);
        $rows = $seen = [];
        $close = 0;
        foreach ($all as $one) {
            try {
                $name = DomainName::clean(is_string($one) ? $one : '');
            } catch (BadName) {
                $this->stderr('Not a domain name: ' . (is_scalar($one) ? $one : gettype($one)) . "\n");
                continue;
            }
            $read = $registry->read($name);
            $domain = $read['domain'] ?? $name;
            if (isset($seen[$domain])) {
                continue;
            }
            $seen[$domain] = true;
            $left = $read['expires'] === null ? null : (int) floor(($read['expires'] - time()) / 86400);
            $isClose = $left !== null && $left <= (int) $this->days;
            $close += (int) $isClose;
            if (!$this->soon || $isClose) {
                $rows[] = [$left ?? PHP_INT_MAX, [
                    DomainName::readable($domain),
                    $read['expires'] === null ? '' : gmdate('Y-m-d', $read['expires']),
                    $left === null ? '' : (string) $left,
                    $read['registrar'] ?? '',
                    match ($read['note']) {
                        Registry::UNPUBLISHED => 'the registry publishes no date',
                        Registry::UNKNOWN => 'not registered',
                        Registry::SILENT => 'the registry did not answer',
                        null => $left < 0 ? 'EXPIRED' : ($isClose ? 'soon' : ''),
                    },
                ]];
            }
        }
        usort($rows, static fn (array $a, array $b): int => $a[0] <=> $b[0]);
        if ($rows !== []) {
            $this->stdout(Table::widget([
                'headers' => ['Domain', 'Expires', 'Days left', 'Registrar', 'Note'],
                'rows' => array_column($rows, 1),
            ]));
        }

        return $close > 0 ? 1 : 0;
    }
}
