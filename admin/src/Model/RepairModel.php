<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\Model;

use ArabyHost\Component\Arabyhosttextrepair\Administrator\Support\Value;
use Joomla\CMS\Factory;
use Joomla\CMS\Language\Text;
use Joomla\CMS\MVC\Model\BaseDatabaseModel;
use Joomla\Database\ParameterType;

\defined('_JEXEC') or die;

/**
 * Looks for damaged Arabic in every table of the site, repairs what was chosen, and can put it back.
 */
class RepairModel extends BaseDatabaseModel
{
    private const CHANGES = '#__arabyhosttextrepair_changes';

    /** Kept by Joomla for itself, or made again from the other tables. */
    private const NOT_TABLES = '/^(session|schemas|updates|update_sites.*|finder_.*|history|ucm_.*|user_keys|user_mfa|webauthn_credentials|tuf_metadata|arabyhosttextrepair_.*)$/';
    private const NOT_FIELDS = ['extensions' => ['manifest_cache', 'custom_data'], 'users' => ['password', 'activation', 'otpKey', 'otep']];

    /** The first of these that a table has names its rows. */
    private const TITLES = ['title', 'name', 'subject', 'label', 'username', 'alias', 'key', 'element'];

    /** Seconds of work in one request, and rows read at a time. */
    private const TIME = 2.0;
    private const ROWS = 100;

    /** Joomla keeps Arabic safely in MySQL and MariaDB with this repair; other databases are not tested. */
    public function isSupported(): bool
    {
        return $this->getDatabase()->getServerType() === 'mysql';
    }

    /**
     * @return array<int, array{name: string, keys: string[], texts: string[], title: string}>
     */
    public function getTables(): array
    {
        $db     = $this->getDatabase();
        $prefix = $db->getPrefix();
        $tables = [];

        foreach ($db->getTableList() as $table) {
            if (!str_starts_with($table, $prefix) || preg_match(self::NOT_TABLES, $name = substr($table, \strlen($prefix)))) {
                continue;
            }

            $columns = $db->getTableColumns($table, false);
            $keys    = array_keys(array_filter($columns, static fn ($column) => $column->Key === 'PRI'));
            $texts   = array_diff(
                array_keys(array_filter($columns, static fn ($column) => preg_match('/^(var)?char|text/i', $column->Type))),
                self::NOT_FIELDS[$name] ?? [],
                $keys
            );

            if ($keys && $texts) {
                $tables[] = ['name' => $name, 'keys' => $keys, 'texts' => array_values($texts), 'title' => current(array_intersect(self::TITLES, array_keys($columns))) ?: ''];
            }
        }

        return $tables;
    }

    /**
     * @param int $at  which table to go on with
     * @param int $row how many of its rows are done
     */
    public function scan(int $at, int $row): array
    {
        $tables = $this->getTables();
        $until  = microtime(true) + self::TIME;
        $found  = [];

        while (isset($tables[$at]) && microtime(true) < $until) {
            $rows = $this->read($tables[$at], $row);

            foreach ($rows as $one) {
                $found = array_merge($found, $this->look($tables[$at], $one));
            }

            $row += \count($rows);

            if (\count($rows) < self::ROWS) {
                $at++;
                $row = 0;
            }
        }

        return ['found' => $found, 'table' => $at, 'row' => $row, 'tables' => \count($tables), 'done' => !isset($tables[$at])];
    }

    /** Rows that hold a letter outside plain English, written as it is or as \u00d8 in settings. */
    private function read(array $table, int $from): array
    {
        $db    = $this->getDatabase();
        $names = array_unique(array_merge($table['keys'], $table['texts'], $table['title'] === '' ? [] : [$table['title']]));
        $where = [];

        foreach ($table['texts'] as $text) {
            $name    = $db->quoteName($text);
            $where[] = 'LENGTH(' . $name . ') <> CHAR_LENGTH(' . $name . ')';
            $where[] = $name . ' LIKE ' . $db->quote('%\\\\\\\\u00%', false);
        }

        $query = $db->getQuery(true)
            ->select($db->quoteName($names))
            ->from($db->quoteName('#__' . $table['name']))
            ->where($where, 'OR')
            ->order($db->quoteName($table['keys']));

        return $db->setQuery($query, $from, self::ROWS)->loadAssocList() ?: [];
    }

    private function look(array $table, array $row): array
    {
        $found = [];

        foreach ($table['texts'] as $text) {
            $fixed = \is_string($row[$text]) && $row[$text] !== '' ? Value::fix($row[$text]) : null;

            if ($fixed === null) {
                continue;
            }

            $title = $table['title'] === '' ? '' : (string) $row[$table['title']];

            [$before, $after] = $this->excerpts($row[$text], $fixed['text']);
            $found[]          = [
                'table' => $table['name'],
                'key'   => array_map('strval', array_intersect_key($row, array_flip($table['keys']))),
                'field' => $text,
                'hash'  => sha1($row[$text]),
                'title' => mb_substr(Value::fix($title)['text'] ?? $title, 0, 80),
                'before' => $before,
                'after'  => $after,
                'steps'  => $fixed['steps'],
                'sure'   => $fixed['sure'],
            ];
        }

        return $found;
    }

    /** The first damaged words, and the same place in the repaired text. Settings are shown as they are written. */
    private function excerpts(string $before, string $after): array
    {
        $readable = static function (string $text): string {
            $text = str_contains($text, '\\u') ? preg_replace_callback('/(?:\\\\u[0-9a-f]{4})+/i', static fn ($found) => json_decode('"' . $found[0] . '"') ?? $found[0], $text) : $text;

            return trim((string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags(str_replace('<', ' <', $text)), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
        };

        $before = $readable($before);
        $after  = $readable($after);
        $same   = \strlen($before ^ $after) - \strlen(ltrim($before ^ $after, "\0"));
        $start  = max(0, mb_strlen(mb_strcut($before, 0, $same)) - 12);
        $lead   = $start > 0 ? '…' : '';

        return [$lead . mb_strimwidth(mb_substr($before, $start), 0, 180, '…'), $lead . mb_strimwidth(mb_substr($after, $start), 0, 110, '…')];
    }

    /** @param array<int, array{table: string, key: array, field: string, hash: string}> $items */
    public function repair(string $batch, array $items): array
    {
        $tables = array_column($this->getTables(), null, 'name');
        $done   = 0;
        $missed = [];

        foreach ($items as $item) {
            $table = $tables[$item['table'] ?? ''] ?? null;
            $field = $item['field'] ?? '';
            $key   = $item['key'] ?? null;

            if (!$table || !\in_array($field, $table['texts'], true) || !\is_array($key) || array_keys($key) !== $table['keys']) {
                $missed[] = Text::_('COM_ARABYHOSTTEXTREPAIR_NOT_FOUND');
                continue;
            }

            $stored = $this->load($table['name'], $key, $field);
            $fixed  = $stored === null || sha1($stored) !== ($item['hash'] ?? '') ? null : Value::fix($stored);

            if ($fixed === null) {
                $missed[] = $table['name'] . ' ' . implode('-', $key) . ', ' . $field . ': ' . Text::_('COM_ARABYHOSTTEXTREPAIR_CHANGED');
                continue;
            }

            try {
                $this->change($table['name'], $key, $field, $stored, $fixed['text'], $batch);
                $done++;
            } catch (\Throwable $e) {
                $missed[] = $table['name'] . ' ' . implode('-', $key) . ', ' . $field . ': ' . $e->getMessage();
            }
        }

        return ['batch' => $batch, 'done' => $done, 'missed' => $missed];
    }

    /** What it was is kept first. Either both are written or neither is. */
    private function change(string $table, array $key, string $field, string $from, string $to, string $batch): void
    {
        $db   = $this->getDatabase();
        $kept = (object) [
            'batch'      => $batch,
            'changed'    => Factory::getDate()->toSql(),
            'user_id'    => (int) $this->getCurrentUser()->id,
            'table_name' => $table,
            'row_key'    => json_encode($key),
            'field_name' => $field,
            'was'        => $from,
            'now_hash'   => sha1($to),
        ];

        $db->transactionStart();

        try {
            $db->insertObject(self::CHANGES, $kept);
            $this->store($table, $key, $field, $to);
            $db->transactionCommit();
        } catch (\Throwable $e) {
            $db->transactionRollback();

            throw $e;
        }

        // A field that is too short, for example, may cut a text without saying so.
        if ($this->load($table, $key, $field) !== $to) {
            $this->store($table, $key, $field, $from);

            throw new \RuntimeException(Text::_('COM_ARABYHOSTTEXTREPAIR_NOT_KEPT'));
        }
    }

    public function undo(string $batch): array
    {
        $db    = $this->getDatabase();
        $until = microtime(true) + self::TIME;
        $names = array_column($this->getTables(), 'name');
        $done  = 0;
        $kept  = 0;

        do {
            $query = $db->getQuery(true)
                ->select('*')
                ->from($db->quoteName(self::CHANGES))
                ->where($db->quoteName('batch') . ' = :batch')
                ->where($db->quoteName('undone') . ' = 0')
                ->order($db->quoteName('id') . ' DESC')
                ->bind(':batch', $batch);
            $changes = $db->setQuery($query, 0, 50)->loadObjectList();

            foreach ($changes as $change) {
                $key    = (array) json_decode($change->row_key, true);
                $stored = \in_array($change->table_name, $names, true) ? $this->load($change->table_name, $key, $change->field_name) : null;
                $same   = $stored !== null && sha1($stored) === $change->now_hash;

                if ($same) {
                    $this->store($change->table_name, $key, $change->field_name, $change->was);
                }

                $same ? $done++ : $kept++;
                $change = (object) ['id' => $change->id, 'undone' => $same ? 1 : 2];
                $db->updateObject(self::CHANGES, $change, 'id');
            }
        } while ($changes && microtime(true) < $until);

        return ['done' => $done, 'kept' => $kept, 'more' => $changes !== []];
    }

    public function forget(string $batch): array
    {
        $db    = $this->getDatabase();
        $query = $db->getQuery(true)->delete($db->quoteName(self::CHANGES))->where($db->quoteName('batch') . ' = :batch')->bind(':batch', $batch);
        $db->setQuery($query)->execute();

        return ['done' => $db->getAffectedRows()];
    }

    /** Pages and menus that Joomla keeps ready still hold the old text. */
    public function finish(): array
    {
        foreach (['', 'page', 'com_content', 'com_modules', 'com_menus', 'com_languages', 'com_plugins', 'com_tags', 'com_contact', '_system'] as $group) {
            $this->cleanCache($group ?: null);
        }

        return ['done' => 1];
    }

    public function getHistory(): array
    {
        $db    = $this->getDatabase();
        $query = $db->getQuery(true)
            ->select([$db->quoteName('batch'), 'MIN(' . $db->quoteName('changed') . ') AS ' . $db->quoteName('changed'), 'COUNT(*) AS ' . $db->quoteName('texts'), 'SUM(' . $db->quoteName('undone') . ' = 0) AS ' . $db->quoteName('active')])
            ->from($db->quoteName(self::CHANGES))
            ->group($db->quoteName('batch'))
            ->order($db->quoteName('changed') . ' DESC');

        return $db->setQuery($query, 0, 20)->loadObjectList() ?: [];
    }

    private function load(string $table, array $key, string $field): ?string
    {
        $db    = $this->getDatabase();
        $query = $db->getQuery(true)->select($db->quoteName($field))->from($db->quoteName('#__' . $table));
        $this->only($query, $key);

        return $db->setQuery($query)->loadResult();
    }

    private function store(string $table, array $key, string $field, string $text): void
    {
        $db    = $this->getDatabase();
        $query = $db->getQuery(true)->update($db->quoteName('#__' . $table))->set($db->quoteName($field) . ' = :text')->bind(':text', $text);
        $this->only($query, $key);
        $db->setQuery($query)->execute();
    }

    private function only($query, array &$key): void
    {
        $i = 0;

        foreach (array_keys($key) as $name) {
            $mark = ':key' . $i++;
            $query->where($this->getDatabase()->quoteName($name) . ' = ' . $mark)->bind($mark, $key[$name], ParameterType::STRING);
        }
    }
}
