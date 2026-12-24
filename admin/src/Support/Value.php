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
                return self::json($stored, $steps, $sure);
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

    /** Only the damaged texts are written again: spaces, order, numbers and the names of the settings stay as they are. */
    private static function json(string $stored, array &$steps, bool &$sure): string
    {
        $made = preg_replace_callback('/"(?:[^"\\\\]|\\\\.)*+"(\s*:)?+/su', static function ($found) use (&$steps, &$sure) {
            $text  = isset($found[1]) ? null : json_decode($found[0]);
            $fixed = \is_string($text) ? self::walk($text, $steps, $sure) : $text;

            if ($fixed === $text) {
                return $found[0];
            }

            foreach ([0, JSON_UNESCAPED_UNICODE, JSON_UNESCAPED_SLASHES] as $form) {
                if (json_encode($text, $form) === $found[0]) {
                    return json_encode($fixed, $form);
                }
            }

            return json_encode($fixed, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }, $stored);

        return $made !== null && json_decode($made) !== null ? $made : $stored;
    }

    /** Nothing was guessed, nothing damaged is left beside it, and it is long enough not to be chance. */
    private static function isSure(string $stored, array $fixed): bool
    {
        $gained = ArabicText::letters($fixed['text']) - ArabicText::letters($stored);
        $joined = mb_strlen($stored) - mb_strlen($fixed['text']);
        $utf8   = str_starts_with($fixed['steps'][0], 'utf8');
        // These two tables hold Arabic letters, so a pair such as "ط،" may be real. Three of them in a row are not.
        $arabic = \in_array($fixed['steps'][0], ['utf8 win1256', 'utf8 dos720'], true);

        return $fixed['guessed'] === 0
            && !preg_match('/\x{FFFD}|\?{3,}/u', $fixed['text'])
            && ($utf8 ? $joined >= 3 || !$arabic : $gained >= 4);
    }
}
