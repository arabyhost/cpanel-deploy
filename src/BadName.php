<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

/** The text is not a domain name. {@see $reason} says why. */
final class BadName extends \InvalidArgumentException
{
    public const EMPTY = 'empty';
    public const ADDRESS = 'address';
    public const ONE_WORD = 'one_word';
    public const PRIVATE = 'private';
    public const INVALID = 'invalid';

    /**
     * @param self::* $reason
     */
    public function __construct(public readonly string $reason)
    {
        parent::__construct("Not a domain name: $reason");
    }
}
