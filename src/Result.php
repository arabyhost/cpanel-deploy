<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

/** The records a domain needs, which of them are there, and what is wrong. */
final class Result
{
    /** @var list<array{type: string, host: string, name: string, value: string, ok: bool}> */
    public array $records = [];

    /** @var list<array{code: string, found: list<string>}> */
    public array $problems = [];

    /**
     * @param list<string> $found
     */
    public function problem(string $code, array $found = []): void
    {
        $this->problems[] = ['code' => $code, 'found' => $found];
    }
}
