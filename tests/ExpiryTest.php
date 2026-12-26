<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use ArabyHost\Yii2\Domains\ExpiryController;
use ArabyHost\Yii2\Domains\Registry;
use Yii;

/** The command and the registry's answers, over real HTTP to a server of the tests. */
final class ExpiryTest extends TestCase
{
    private const LIST = 'http://127.0.0.1:8098/dns.json';

    private static string $folder;

    /** @var resource */
    private static $server;

    public static function setUpBeforeClass(): void
    {
        self::$folder = sys_get_temp_dir() . '/yii2-domain-tools-' . getmypid();
        @mkdir(self::$folder);
        $server = proc_open(
            [PHP_BINARY, '-S', '127.0.0.1:8098', __DIR__ . '/fake-registry.php'],
            [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
            $pipes,
            null,
            ['FAKE_REGISTRY' => self::$folder],
        );
        self::assertIsResource($server);
        self::$server = $server;
        for ($i = 0; $i < 100 && @fsockopen('127.0.0.1', 8098) === false; $i++) {
            usleep(50_000);
        }
    }

    public static function tearDownAfterClass(): void
    {
        proc_terminate(self::$server);
        proc_close(self::$server);
    }

    /**
     * @param array<string, mixed> $config
     *
     * @return array{int, string, string} the exit code, the output and the errors
     */
    private function command(array $config, string ...$arguments): array
    {
        $controller = new class ('domain-expiry', Yii::$app, $config + ['registry' => ['class' => Registry::class, 'list' => self::LIST]]) extends ExpiryController {
            public string $out = '';
            public string $err = '';

            public function stdout($string): int
            {
                $this->out .= $string;

                return strlen($string);
            }

            public function stderr($string): int
            {
                $this->err .= $string;

                return strlen($string);
            }
        };
        $code = $controller->runAction('index', $arguments);

        return [is_int($code) ? $code : -1, $controller->out, $controller->err];
    }

    /**
     * @return list<string>
     */
    private function asked(): array
    {
        return @file(self::$folder . '/asked.txt', FILE_IGNORE_NEW_LINES) ?: [];
    }

    protected function setUp(): void
    {
        parent::setUp();
        @unlink(self::$folder . '/asked.txt');
    }

    public function testTheListWithTheClosestFirst(): void
    {
        [$code, $out, $err] = $this->command(['domains' => static fn (): iterable => [
            'far.com', 'https://shop.example.co.uk/', 'www.late.com', 'late.com', 'close.com', 'متجر.com', 'example.de', 'example.eg', 'nobody.com', 'example.org', 'busy.net', 'printer.local',
        ]]);

        self::assertSame(1, $code);
        self::assertSame("Not a domain name: printer.local\n", $err);
        $rows = array_values(array_filter(array_map(
            static fn (string $line): string => trim((string) preg_replace('/\s*[│║]\s*/u', '|', $line), '| '),
            preg_grep('/\w/u', explode("\n", $out)) ?: [],
        )));
        $day = static fn (string $in): string => gmdate('Y-m-d', strtotime("$in +1 hour"));
        self::assertSame([
            'Domain|Expires|Days left|Registrar|Note',
            "late.com|{$day('-3 days')}|-3|Nile Names|EXPIRED",
            "close.com|{$day('+12 days')}|12|Nile Names|soon",
            "example.co.uk|{$day('+20 days')}|20|Nile Names|soon",
            "متجر.com|{$day('+200 days')}|200|Nile Names",
            "far.com|{$day('+400 days')}|400|Nile Names",
            'example.de||||the registry publishes no date',
            'example.eg||||the registry publishes no date',
            'nobody.com||||not registered',
            'example.org||||the registry did not answer',
            'busy.net||||the registry did not answer',
        ], $rows);
    }

    public function testACronJobIsSilentUntilADateIsClose(): void
    {
        self::assertSame([0, '', ''], $this->command(['domains' => ['far.com', 'example.de'], 'soon' => true]));

        [$code, $out] = $this->command(['domains' => ['far.com', 'close.com'], 'soon' => true]);
        self::assertSame(1, $code);
        self::assertStringContainsString('close.com', $out);
        self::assertStringNotContainsString('far.com', $out);

        self::assertSame(0, $this->command(['domains' => ['close.com'], 'days' => 10])[0]);
    }

    public function testNamesOnTheCommandLine(): void
    {
        [, $out] = $this->command(['domains' => ['far.com']], 'close.com,late.com');

        self::assertStringContainsString('late.com', $out);
        self::assertStringNotContainsString('far.com', $out);
    }

    public function testAnswersAreKeptAndSilenceIsNot(): void
    {
        $this->command(['domains' => ['far.com', 'busy.net']]);
        $this->command(['domains' => ['far.com', 'busy.net']]);

        self::assertSame(['/dns.json', '/rdap/domain/far.com', '/rdap/domain/busy.net', '/rdap/domain/busy.net'], $this->asked());
    }

    public function testWithoutTheListNothingIsClaimed(): void
    {
        $registry = new Registry(['list' => 'http://127.0.0.1:1/dns.json', 'cache' => null]);

        self::assertSame(Registry::SILENT, $registry->read('example.com')['note']);
    }
}
