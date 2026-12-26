<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use ArabyHost\Yii2\Domains\Dns;
use ArabyHost\Yii2\Domains\DnsSilent;

/** A small DNS for the tests: name => type => values. Answers like a resolver, so an A question follows a CNAME. */
final class FakeDns implements Dns
{
    /**
     * @param array<string, array<string, list<string>>>|null $records null when no resolver answers
     */
    public function __construct(private ?array $records)
    {
    }

    public function ask(string $name, string $type): array
    {
        if ($this->records === null) {
            throw new DnsSilent();
        }
        $here = $this->records[$name] ?? [];
        if ($type !== 'CNAME' && isset($here['CNAME'])) {
            return $this->ask($here['CNAME'][0], $type);
        }

        return $here[$type] ?? [];
    }
}
