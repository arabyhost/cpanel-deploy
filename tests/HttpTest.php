<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\CustomerDomain;
use ArabyHost\CustomerDomains\Http\AskController;
use ArabyHost\CustomerDomains\Http\OnCustomerDomain;
use ArabyHost\CustomerDomains\Rules\Domain;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Validator;
use PHPUnit\Framework\Attributes\DataProvider;

final class HttpTest extends TestCase
{
    protected function defineRoutes($router): void
    {
        Route::get('/caddy/ask', AskController::class);
        Route::domain('saas-example.com')->group(static function (): void {
            Route::get('/', static fn (Request $request): string => 'our own site, ' . var_export($request->customerDomain(), true));
            Route::get('/admin', static fn (): string => 'admin');
        });
        Route::middleware(OnCustomerDomain::class)->group(static function (): void {
            Route::get('/', static fn (Request $request): string => $request->customerDomain()?->owner?->getAttribute('title') . "'s shop");
        });
    }

    public function testEachHostGetsItsOwnShop(): void
    {
        $this->get('http://shop.example.com/')->assertNotFound();
        $this->connected($this->add('Mona'));

        foreach (['shop.example.com', 'SHOP.example.com:443'] as $host) {
            $this->get("http://$host/")->assertOk()->assertSee("Mona's shop", false);
        }
    }

    public function testYourOwnSiteStaysYours(): void
    {
        $this->connected($this->add('Mona'));

        $this->get('http://saas-example.com/')->assertOk()->assertSee('our own site, NULL');
        $this->get('http://saas-example.com/admin')->assertOk();
        $this->get('http://shop.example.com/admin')->assertNotFound();
        $this->get('http://192.0.2.1/')->assertNotFound();
    }

    public function testCaddyGetsAYesOnlyForConnectedDomains(): void
    {
        $domain = $this->add('Mona');
        foreach (['?domain=shop.example.com', '?domain=', '', '?domain[]=x'] as $query) {
            $this->get("http://localhost/caddy/ask$query")->assertNotFound();
        }
        $this->connected($domain);
        $this->get('http://localhost/caddy/ask?domain=shop.example.com')->assertOk();
        $domain->delete();
        $this->get('http://localhost/caddy/ask?domain=shop.example.com')->assertNotFound();
    }

    #[DataProvider('typed')]
    public function testTheRule(mixed $typed, ?string $name, ?string $error = null): void
    {
        $validator = Validator::make(['domain' => $typed], ['domain' => ['required', new Domain()]]);

        self::assertSame($error, $validator->errors()->first() ?: null);
        self::assertSame($name, $validator->fails() ? null : $validator->validated()['domain']);
    }

    /**
     * @return list<array{0: mixed, 1: string|null, 2?: string}>
     */
    public static function typed(): array
    {
        return [
            ['https://Shop.Example.com/cart?x=1', 'shop.example.com'],
            [' متجر.com ', 'xn--pgbep1f.com'],
            ['notsaas-example.com', 'notsaas-example.com'],
            ['admin.saas-example.com', null, 'This name belongs to us. Type a domain of your own.'],
            [Zones::TARGET, null, 'This name belongs to us. Type a domain of your own.'],
            ['203.0.113.10', null, 'This is a server address. Type a domain name, such as shop.example.com.'],
            ['myshop', null, 'The name has no ending. Type it in full, such as shop.example.com.'],
            ['shop.local', null, 'This name works only inside a private network.'],
            ['my shop.com', null, 'This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.'],
            [['x'], null, 'Type a domain name.'],
        ];
    }

    public function testBothLanguagesHaveEverySentence(): void
    {
        [$en, $ar] = [require __DIR__ . '/../lang/en/messages.php', require __DIR__ . '/../lang/ar/messages.php'];

        self::assertSame(array_keys($en), array_keys($ar));
        foreach ($en as $code => $sentence) {
            foreach ([':name', ':found'] as $value) {
                self::assertSame(str_contains($sentence, $value), str_contains($ar[$code], $value), $code);
            }
        }
        self::assertInstanceOf(CustomerDomain::class, new CustomerDomain());
    }
}
