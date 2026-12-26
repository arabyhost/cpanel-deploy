<?php

/* Stands in for IANA's list and for the registries: php -S 127.0.0.1:8098 tests/fake-registry.php */

declare(strict_types=1);

$path = (string) parse_url((string) $_SERVER['REQUEST_URI'], PHP_URL_PATH);
file_put_contents(getenv('FAKE_REGISTRY') . '/asked.txt', "$path\n", FILE_APPEND | LOCK_EX);

$domain = static fn (string $days, string $registrar = 'Nile Names'): array => [
    'objectClassName' => 'domain',
    'events' => [['eventAction' => 'registration', 'eventDate' => '2001-01-01T00:00:00Z'], ['eventAction' => 'expiration', 'eventDate' => gmdate('Y-m-d\TH:i:s\Z', strtotime($days))]],
    'entities' => [['roles' => ['abuse'], 'vcardArray' => ['vcard', [['fn', [], 'text', 'Somebody']]]], ['roles' => ['registrar'], 'vcardArray' => ['vcard', [['version', [], 'text', '4.0'], ['fn', [], 'text', $registrar]]]]],
];
$answers = [
    '/dns.json' => ['services' => [
        [['com', 'uk', 'net'], ['http://127.0.0.1:8098/rdap/']],
        [['de'], ['http://127.0.0.1:8098/de']],
        [['org'], ['http://127.0.0.1:1/']],
    ]],
    '/rdap/domain/far.com' => $domain('+400 days +1 hour'),
    '/rdap/domain/close.com' => $domain('+12 days +1 hour'),
    '/rdap/domain/late.com' => $domain('-3 days +1 hour'),
    '/rdap/domain/xn--pgbep1f.com' => $domain('+200 days +1 hour'),
    // A registry that answers for co.uk itself, without a date.
    '/rdap/domain/co.uk' => ['objectClassName' => 'domain', 'events' => []],
    '/rdap/domain/example.co.uk' => $domain('+20 days +1 hour'),
    '/de/domain/example.de' => ['objectClassName' => 'domain', 'events' => [['eventAction' => 'last changed', 'eventDate' => '2020-01-01T00:00:00Z']]],
];
http_response_code(isset($answers[$path]) ? 200 : ($path === '/rdap/domain/busy.net' ? 503 : 404));
header('Content-Type: application/rdap+json');
echo json_encode($answers[$path] ?? ['errorCode' => 404]);
