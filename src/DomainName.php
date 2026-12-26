<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

/** A domain name as people type it, brought to the one form that servers compare, and back. */
final class DomainName
{
    /** Endings that nobody can register (RFC 2606, 6761, 6762, 7686, 8375, 9476, and .internal). */
    private const PRIVATE = '/\.(?:alt|arpa|corp|example|home|internal|intranet|invalid|lan|local|localhost|onion|test)$/';

    /** Marks that a copied text carries along: direction marks, soft hyphens, spaces without width. */
    private const INVISIBLE = '/[\x{00AD}\x{061C}\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}\x{2066}-\x{2069}\x{FEFF}]/u';

    private const IDN = IDNA_NONTRANSITIONAL_TO_ASCII | IDNA_CHECK_BIDI | IDNA_CHECK_CONTEXTJ;

    /**
     * `https://Shop.Example.com/cart` becomes `shop.example.com`, and `متجر.com` becomes `xn--pgbep1f.com`.
     *
     * @throws BadName
     */
    public static function clean(string $text): string
    {
        if (!mb_check_encoding($text, 'UTF-8')) {
            throw new BadName(BadName::INVALID);
        }
        $text = trim((string) preg_replace(self::INVISIBLE, '', $text));
        $text = (string) preg_replace(['~^[a-z][a-z0-9+.-]*://|^//~i', '~^[^/?#@]*@~'], '', $text);
        $text = (string) preg_replace('~[/?#\\\\].*$~s', '', $text);
        if ($text === '') {
            throw new BadName(BadName::EMPTY);
        }
        $host = (string) preg_replace('/:\d*$/', '', $text);
        if ($text[0] === '[' || filter_var($text, FILTER_VALIDATE_IP) !== false || preg_match('/^[\d.]+$/', $host) === 1) {
            throw new BadName(BadName::ADDRESS);
        }
        $name = strtolower($host);
        if (preg_match('/[^\x21-\x7E]/', $name) === 1) {
            $name = @idn_to_ascii($host, self::IDN, INTL_IDNA_VARIANT_UTS46);
        }
        $name = rtrim((string) $name, '.');
        $label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
        if (preg_match("/^$label(?:\\.$label)*$/", $name) !== 1 || strlen($name) > 253) {
            throw new BadName(BadName::INVALID);
        }
        if (!str_contains($name, '.')) {
            throw new BadName(BadName::ONE_WORD);
        }
        if (preg_match(self::PRIVATE, $name) === 1) {
            throw new BadName(BadName::PRIVATE);
        }
        if (preg_match('/\.(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/', $name) !== 1) {
            throw new BadName(BadName::INVALID);
        }

        return $name;
    }

    /** `xn--pgbep1f.com` as its owner reads it: `متجر.com`. What cannot be read stays as it is. */
    public static function readable(string $name): string
    {
        if (!str_contains($name, 'xn--')) {
            return $name;
        }
        $readable = @idn_to_utf8($name, IDNA_NONTRANSITIONAL_TO_UNICODE, INTL_IDNA_VARIANT_UTS46);

        return is_string($readable) && $readable !== '' ? $readable : $name;
    }

    /**
     * Whether the name is one of these or lies under one: `shop.example.com` under `example.com`.
     *
     * @param iterable<string> $parents
     */
    public static function isUnder(string $name, iterable $parents): bool
    {
        foreach ($parents as $parent) {
            $parent = strtolower(rtrim($parent, '.'));
            if ($parent !== '' && ($name === $parent || str_ends_with($name, ".$parent"))) {
                return true;
            }
        }

        return false;
    }
}
