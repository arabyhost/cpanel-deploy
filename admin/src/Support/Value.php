<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\Support;

\defined('_JEXEC') or die;

/**
 * What one field of the database holds: a text, or JSON with texts in it, which is how Joomla keeps settings.
 */
final class Value
{
    /**
     * @return ?array{text: string, steps: string[], sure: bool} null when there is nothing to repair
     */
    public static function fix(string $stored): ?array
    {
        // PHP's own format counts the bytes of each text, so a repaired one would not open again.
        if (preg_match('/^[aOsC]:\d+:/', $stored)) {
            return null;
        }

        $steps = [];
        $sure  = true;
        $text  = self::walk($stored, $steps, $sure);

        return $text === $stored ? null : ['text' => $text, 'steps' => array_values(array_unique($steps)), 'sure' => $sure];
    }

    private static function walk(string $stored, array &$steps, bool &$sure): string
    {
        if (preg_match('/^\s*[\[{]/', $stored)) {
            $data = json_decode($stored);

            if (\is_array($data) || \is_object($data)) {
                return self::json($stored, $data, $steps, $sure);
            }
        }

        $fixed = ArabicText::fix($stored);

        if ($fixed['steps'] !== [] && $fixed['text'] !== $stored) {
            $steps = array_merge($steps, $fixed['steps']);
            $sure  = $sure && self::isSure($stored, $fixed);

            return $fixed['text'];
        }

        return $stored;
    }

    /** Settings are written back in the very form they had, or not at all. */
    private static function json(string $stored, array|object $data, array &$steps, bool &$sure): string
    {
        foreach ([0, JSON_UNESCAPED_UNICODE, JSON_UNESCAPED_SLASHES, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES] as $form) {
            foreach ([$form, $form | JSON_PRETTY_PRINT] as $flags) {
                if (json_encode($data, $flags) !== $stored) {
                    continue;
                }

                $made = json_encode(self::each($data, $steps, $sure), $flags);

                return $made === false ? $stored : $made;
            }
        }

        return $stored;
    }

    private static function each(mixed $data, array &$steps, bool &$sure): mixed
    {
        if (\is_string($data)) {
            return self::walk($data, $steps, $sure);
        }

        if (\is_array($data)) {
            return array_map(static function ($one) use (&$steps, &$sure) {
                return self::each($one, $steps, $sure);
            }, $data);
        }

        if (\is_object($data)) {
            foreach (get_object_vars($data) as $name => $one) {
                $data->$name = self::each($one, $steps, $sure);
            }
        }

        return $data;
    }

    /** Nothing was guessed, nothing damaged is left beside it, and it is long enough not to be chance. */
    private static function isSure(string $stored, array $fixed): bool
    {
        $gained = ArabicText::letters($fixed['text']) - ArabicText::letters($stored);
        $utf8   = str_starts_with($fixed['steps'][0], 'utf8');

        return $fixed['guessed'] === 0
            && !preg_match('/\x{FFFD}|\?{3,}/u', $fixed['text'])
            && ($utf8 ? $gained >= 2 || !str_ends_with($fixed['steps'][0], '1256') : $gained >= 4);
    }
}
