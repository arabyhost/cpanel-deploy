<?php

/**
 * @package    ArabyHost Text Repair
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

namespace ArabyHost\Component\Arabyhosttextrepair\Administrator\Support;

\defined('_JEXEC') or die;

/**
 * Arabic text that shows as symbols, and the text it was.
 *
 * The letters are still there: their bytes were read with the wrong table, so "السلام" became "Ø§Ù„Ø³Ù„Ø§Ù…",
 * "ط§ظ„ط³ظ„ط§ظ…" or "ÇáÓáÇã". Writing the symbols back to bytes with that same table and reading them with the
 * right one gives the letters again, as many times as it happened.
 */
final class ArabicText
{
    /** The upper half (bytes 80 to FF) of each table that text is read with by mistake. \0 is an unused byte. */
    private const TABLES = [
        'win1252' => "€\u{81}‚ƒ„…†‡ˆ‰Š‹Œ\u{8D}Ž\u{8F}\u{90}‘’“”•–—˜™š›œ\u{9D}žŸ\u{A0}¡¢£¤¥¦§¨©ª«¬\u{AD}®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ",
        'win1256' => "€\u{67E}‚ƒ„…†‡ˆ‰\u{679}‹Œ\u{686}\u{698}\u{688}\u{6AF}‘’“”•–—\u{6A9}™\u{691}›œ\u{200C}\u{200D}\u{6BA}\u{A0}\u{60C}¢£¤¥¦§¨©\u{6BE}«¬\u{AD}®¯°±²³´µ¶·¸¹\u{61B}»¼½¾\u{61F}\u{6C1}\u{621}\u{622}\u{623}\u{624}\u{625}\u{626}\u{627}\u{628}\u{629}\u{62A}\u{62B}\u{62C}\u{62D}\u{62E}\u{62F}\u{630}\u{631}\u{632}\u{633}\u{634}\u{635}\u{636}×\u{637}\u{638}\u{639}\u{63A}\u{640}\u{641}\u{642}\u{643}à\u{644}â\u{645}\u{646}\u{647}\u{648}çèéêë\u{649}\u{64A}îï\u{64B}\u{64C}\u{64D}\u{64E}ô\u{64F}\u{650}÷\u{651}ù\u{652}ûü\u{200E}\u{200F}\u{6D2}",
        'mac' => "ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»…\u{A0}ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\u{F8FF}ÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ",
        'dos437' => "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u{A0}",
        'dos850' => "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u{AD}±‗¾¶§÷¸°¨·¹³²■\u{A0}",
        'dos720' => "\u{80}\u{81}éâ\u{84}à\u{86}çêëèïî\u{8D}\u{8E}\u{8F}\u{90}\u{651}\u{652}ô¤\u{640}ûù\u{621}\u{622}\u{623}\u{624}£\u{625}\u{626}\u{627}\u{628}\u{629}\u{62A}\u{62B}\u{62C}\u{62D}\u{62E}\u{62F}\u{630}\u{631}\u{632}\u{633}\u{634}\u{635}«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀\u{636}\u{637}\u{638}\u{639}\u{63A}\u{641}µ\u{642}\u{643}\u{644}\u{645}\u{646}\u{647}\u{648}\u{649}\u{64A}≡\u{64B}\u{64C}\u{64D}\u{64E}\u{64F}\u{650}≈°∙·√ⁿ²■\u{A0}",
        'iso6' => "\u{80}\u{81}\u{82}\u{83}\u{84}\u{85}\u{86}\u{87}\u{88}\u{89}\u{8A}\u{8B}\u{8C}\u{8D}\u{8E}\u{8F}\u{90}\u{91}\u{92}\u{93}\u{94}\u{95}\u{96}\u{97}\u{98}\u{99}\u{9A}\u{9B}\u{9C}\u{9D}\u{9E}\u{9F}\u{A0}\u{0}\u{0}\u{0}¤\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{60C}\u{AD}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{61B}\u{0}\u{0}\u{0}\u{61F}\u{0}\u{621}\u{622}\u{623}\u{624}\u{625}\u{626}\u{627}\u{628}\u{629}\u{62A}\u{62B}\u{62C}\u{62D}\u{62E}\u{62F}\u{630}\u{631}\u{632}\u{633}\u{634}\u{635}\u{636}\u{637}\u{638}\u{639}\u{63A}\u{0}\u{0}\u{0}\u{0}\u{0}\u{640}\u{641}\u{642}\u{643}\u{644}\u{645}\u{646}\u{647}\u{648}\u{649}\u{64A}\u{64B}\u{64C}\u{64D}\u{64E}\u{64F}\u{650}\u{651}\u{652}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}\u{0}",
    ];

    private const AS_UTF8 = ['win1252', 'win1256', 'mac', 'dos437', 'dos850', 'dos720'];

    /** How often each letter comes in Arabic, per thousand. Tells two readings of the same bytes apart. */
    private const COMMON = [
        'ا' => 150, 'ل' => 115, 'ي' => 80, 'م' => 65, 'ن' => 60, 'و' => 60, 'ر' => 50, 'ت' => 50, 'ب' => 40, 'ة' => 38, 'ع' => 35, 'د' => 32,
        'س' => 30, 'ف' => 28, 'ه' => 28, 'ك' => 22, 'أ' => 22, 'ق' => 22, 'ح' => 20, 'ج' => 15, 'ش' => 12, 'ص' => 11, 'ى' => 11, 'خ' => 9,
        'إ' => 9, 'ط' => 9, 'ز' => 7, 'ض' => 6, 'ث' => 6, 'ذ' => 5, 'غ' => 4, 'ئ' => 4, 'ء' => 4, 'آ' => 2, 'ظ' => 2, 'ؤ' => 2,
    ];

    private const ARABIC  = '/[\x{0621}-\x{064A}\x{0671}-\x{06D3}]/u';
    private const SHAPES  = '/[\x{FB50}-\x{FD3D}\x{FD50}-\x{FDC7}\x{FE70}-\x{FEFC}]/u';
    private const SYMBOLS = '/[^\x00-\x7F\x{0600}-\x{06FF}]/u';

    /** @var array<string, string[]> the 128 signs of each table */
    private static array $signs = [];

    /** @var array<string, array<string, int>> the byte of each sign */
    private static array $bytes = [];

    private static string $expected = '';

    /**
     * @return array{text: string, steps: string[], guessed: int} no steps when there is nothing to repair; guessed
     *         counts the letters whose second byte was missing and that were put back by what fits best (ف, ح)
     */
    public static function fix(string $text): array
    {
        $steps   = [];
        $guessed = 0;

        for ($round = 0; $round < 6; $round++) {
            $next = self::step($text);

            if ($next === null || $next['text'] === $text) {
                break;
            }

            $text = $next['text'];
            $guessed += $next['guessed'];
            $steps[] = $next['step'];
        }

        return ['text' => $text, 'steps' => $steps, 'guessed' => $guessed];
    }

    /** How a text looks after a mistake: its bytes read with another table. For the tests. */
    public static function damage(string $text, string $as): string
    {
        self::prepare();

        return implode('', array_map(static fn ($byte) => \ord($byte) < 128 ? $byte : self::$signs[$as][\ord($byte) - 128], str_split($text)));
    }

    public static function letters(string $text): int
    {
        return (int) preg_match_all(self::ARABIC, $text);
    }

    private static function step(string $text): ?array
    {
        if (!preg_match('/[^\x00-\x7F]/', $text) || !mb_check_encoding($text, 'UTF-8')) {
            return null;
        }

        self::prepare();
        $best = null;

        foreach (self::AS_UTF8 as $as) {
            $made = self::utf8($text, $as);

            if ($made === null) {
                continue;
            }

            // No letters yet can still be right: it was damaged more than once, and the next round goes on.
            $gained = self::letters($made['text']) + (int) preg_match_all(self::SHAPES, $made['text']);
            $score  = $made['used'] - $made['guessed'] + ($gained ? 1 : 0);

            if ($best === null || $score > $best['score']) {
                $best = ['text' => $made['text'], 'step' => 'utf8 ' . $as, 'guessed' => $made['guessed'], 'score' => $score];
            }
        }

        if ($best !== null) {
            return $best;
        }

        foreach (['win1252', 'mac'] as $as) {
            foreach (['win1256', 'iso6'] as $from) {
                $made = self::oneByte($text, $from, $as);

                if ($made === null) {
                    continue;
                }

                $score = self::likely($made['text']) - $made['left'] * 2 + ($from === 'win1256' ? 0.4 : 0);

                if ($best === null || $score > $best['score']) {
                    $best = ['text' => $made['text'], 'step' => $from . ' ' . $as, 'guessed' => 0, 'score' => $score];
                }
            }
        }

        return $best;
    }

    /**
     * UTF-8 read with a one-byte table. Only whole, valid sequences are put back, so good text beside the symbols
     * stays as it is. A word has to be made of nothing else: "فقط،" is not one of them.
     *
     * @return ?array{text: string, guessed: int, used: int}
     */
    private static function utf8(string $text, string $table): ?array
    {
        $guessed = 0;
        $hits    = 0;
        $longest = 0;
        // These two tables hold Arabic letters themselves, so one letter that doesn't fit means it is real text.
        $arabic = $table === 'win1256' || $table === 'dos720';

        $made = preg_replace_callback('/[^\x00-\x7F]+/u', static function ($found) use ($table, $arabic, &$guessed, &$hits, &$longest) {
            $word = self::word(mb_str_split($found[0]), $table);

            if (!$word['good'] || $word['bad'] * 2 > $word['used'] || ($arabic && ($word['bad'] || $word['filled'] > $word['good']))) {
                return $found[0];
            }

            $hits += $word['used'];
            $longest = max($longest, $word['good']);
            $guessed += $word['filled'];

            return $word['text'];
        }, $text);

        // A lone "ط،" in good text looks like one damaged letter, and a few signs can fit by chance.
        if ($made === null || !$hits || ($arabic && $longest < 2) || $hits * 2 < (int) preg_match_all(self::SYMBOLS, $text)) {
            return null;
        }

        return ['text' => $made, 'guessed' => $guessed, 'used' => $hits];
    }

    /** @param string[] $signs */
    private static function word(array $signs, string $table): array
    {
        $word  = ['text' => '', 'good' => 0, 'used' => 0, 'bad' => 0, 'filled' => 0];
        $bytes = array_map(static fn ($sign) => self::$bytes[$table][$sign] ?? -1, $signs);
        $count = \count($signs);

        for ($i = 0; $i < $count; $i++) {
            $byte = $bytes[$i];
            $size = $byte >= 0xC2 && $byte <= 0xDF ? 2 : ($byte >= 0xE0 && $byte <= 0xEF ? 3 : ($byte >= 0xF0 && $byte <= 0xF4 ? 4 : 0));

            if ($size && $i + $size <= $count) {
                $letter = implode('', array_map(static fn ($one) => $one < 0 ? '' : \chr($one), \array_slice($bytes, $i, $size)));

                if (\strlen($letter) === $size && mb_check_encoding($letter, 'UTF-8') && preg_match(self::$expected, $letter)) {
                    $word['text'] .= $letter;
                    $word['good']++;
                    $word['used'] += $size;
                    $i += $size - 1;
                    continue;
                }
            }

            // The second byte of ف (81) and of ح (AD) has no visible symbol, and is often lost when text is copied.
            if ($byte === 0xD9 || $byte === 0xD8) {
                $word['text'] .= $byte === 0xD9 ? 'ف' : 'ح';
                $word['filled']++;
                continue;
            }

            $word['text'] .= $signs[$i];
            $word['bad']++;
        }

        return $word;
    }

    /**
     * One-byte Arabic read as a Western table: "ÇáÓáÇã".
     *
     * @return ?array{text: string, left: int}
     */
    private static function oneByte(string $text, string $from, string $as): ?array
    {
        // In Arabic text with « » or » signs, the signs are the only thing that fits.
        if (self::letters($text) >= (int) preg_match_all(self::SYMBOLS, $text)) {
            return null;
        }

        $hits = 0;
        $left = 0;
        $made = preg_replace_callback('/[^\x00-\x7F]+/u', static function ($found) use ($from, $as, &$hits, &$left) {
            $run = '';

            foreach ($signs = mb_str_split($found[0]) as $sign) {
                $letter = isset(self::$bytes[$as][$sign]) ? self::$signs[$from][self::$bytes[$as][$sign] - 128] : "\0";

                if ($letter === "\0") {
                    $left += \count($signs);

                    return $found[0];
                }

                $run .= $letter;
            }

            $hits += self::letters($run);

            return $run;
        }, $text);

        if ($made === null || $hits < 2) {
            return null;
        }

        // French and Spanish have such letters too, but always beside plain ones: "déjà", never whole words of them.
        preg_match_all('/[A-Za-z\x{0080}-\x{10FFFF}]{2,}/u', $text, $words);
        $words = array_filter($words[0], static fn ($word) => preg_match('/[^\x00-\x7F]/', $word));
        $whole = \count(array_filter($words, static fn ($word) => !preg_match('/[A-Za-z]/', $word)));

        return $whole && $whole * 2 >= \count($words) ? ['text' => $made, 'left' => $left] : null;
    }

    private static function likely(string $text): float
    {
        preg_match_all('/[\x{0621}-\x{0652}\x{0671}-\x{06D3}]/u', $text, $signs);
        $count = \count($signs[0]) ?: 1;
        $sum   = 0.0;

        foreach (array_count_values($signs[0]) as $sign => $times) {
            $sum += $times * log((self::COMMON[$sign] ?? (preg_match('/[\x{064B}-\x{0652}]/u', $sign) ? 1 : 0.05)) / 1000);
        }

        $sum -= 4 * (int) preg_match_all('/[À-ÿ]/u', $text);

        return $sum / $count + 2 * (int) preg_match_all('/(^|[^\x{0621}-\x{064A}])[وفبك]?ال/u', $text) / $count;
    }

    private static function prepare(): void
    {
        if (self::$expected !== '') {
            return;
        }

        foreach (self::TABLES as $name => $row) {
            self::$signs[$name] = mb_str_split($row);
            self::$bytes[$name] = [];

            foreach (self::$signs[$name] as $i => $sign) {
                if ($sign !== "\0") {
                    self::$bytes[$name][$sign] = $i + 128;
                }
            }
        }

        // Arabic, its marks and shapes, emoji, or a sign from the tables themselves (damaged twice).
        self::$expected = '/[' . preg_quote(str_replace("\0", '', implode('', self::TABLES)), '/') . '\x{060C}-\x{060F}\x{061B}-\x{06FF}\x{2000}-\x{206F}'
            . '\x{20A0}-\x{20CF}\x{2190}-\x{22FF}\x{2500}-\x{27BF}\x{FB50}-\x{FDFF}\x{FE0F}\x{FE70}-\x{FEFF}\x{FFFD}\x{1F000}-\x{1FAFF}]/u';
    }
}
