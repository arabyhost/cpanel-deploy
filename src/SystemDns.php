<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

/** The resolver of the server, through PHP's own dns_get_record(). */
final class SystemDns implements Dns
{
    private const TYPES = [
        'A' => [DNS_A, 'ip'],
        'AAAA' => [DNS_AAAA, 'ipv6'],
        'CNAME' => [DNS_CNAME, 'target'],
        'SOA' => [DNS_SOA, 'host'],
    ];

    public function ask(string $name, string $type): array
    {
        [$constant, $field] = self::TYPES[$type];
        // With the dot at the end, the server's own search domains are not tried.
        $answer = @dns_get_record($name . '.', $constant);
        if ($answer === false) {
            throw new DnsSilent("The DNS did not answer for $name ($type).");
        }
        $values = [];
        foreach ($answer as $record) {
            $value = $record[$field] ?? null;
            if (is_string($value) && $value !== '') {
                $values[] = strtolower(rtrim($value, '.'));
            }
        }

        return $values;
    }
}
