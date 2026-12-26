# A new Laravel application that follows the README, with a real Caddy in front of it
[ -n "$DB" ] && exit 0
set -x
L=$([ "$VERSIONS" = 10 ] && echo 12 || echo 13); PKG=$PWD
composer create-project -q --prefer-dist --no-interaction "laravel/laravel:^$L.0" /tmp/app 2>&1 | tail -5; cd /tmp/app
composer config repositories.p "{\"type\":\"path\",\"url\":\"$PKG\",\"options\":{\"symlink\":false}}"
composer require --no-interaction --no-progress "arabyhost/laravel-customer-domains:@dev" 2>&1 | grep -i 'locking arabyhost\|error\|problem'
sed -i 's#^APP_URL=.*#APP_URL=https://example-saas.com#' .env
printf 'CUSTOMER_DOMAINS_TARGET=customers.example-saas.com\nCUSTOMER_DOMAINS_ADDRESSES=203.0.113.10\n' >> .env
php artisan vendor:publish --tag=customer-domains-migrations; ls database/migrations
python3 - "$PKG/README.md" <<'P'
import re,sys
r=open(sys.argv[1]).read()
b=re.findall(r'```php\n(.*?)```',r,re.S); blade=re.search(r'```blade\n(.*?)```',r,re.S).group(1)
shop=[x for x in b if 'class Shop' in x][0]
open('app/Models/Shop.php','w').write('<?php\nnamespace App\\Models;\nuse Illuminate\\Database\\Eloquent\\Model;\n'+shop.replace('use HasCustomerDomains;\n}','use HasCustomerDomains;\n protected $guarded=[]; }'))
u=open('app/Models/User.php').read().rstrip(); u=u[:u.rindex('}')]+'public function shop() { return $this->hasOne(Shop::class); }\n}\n'
open('app/Models/User.php','w').write(u)
open('database/migrations/2027_01_01_000000_create_shops_table.php','w').write('''<?php
use Illuminate\\Support\\Facades\\Schema;
return new class extends Illuminate\\Database\\Migrations\\Migration { public function up(): void { Schema::create('shops', function ($t) { $t->id(); $t->foreignId('user_id'); $t->string('name'); $t->timestamps(); }); } };
''')
store=[x for x in b if 'public function store' in x][0]
uses,body=store.split('\n\n',1)
open('app/Http/Controllers/DomainController.php','w').write('<?php\nnamespace App\\Http\\Controllers;\nuse Illuminate\\Http\\Request;\n'+uses+'\nclass DomainController {\n'+body+'}\n')
open('resources/views/domain.blade.php','w').write(blade)
c=[x for x in b if 'Schedule::command' in x][0]
open('routes/console.php','a').write('\nuse Illuminate\\Support\\Facades\\Schedule;\n'+c)
w=[x for x in b if 'AskController' in x][0]
open('routes/web.php','w').write('<?php\nuse Illuminate\\Http\\Request;\nuse Illuminate\\Support\\Facades\\Route;\n'+w+"\nRoute::domain('example-saas.com')->post('/domains', [App\\Http\\Controllers\\DomainController::class, 'store']);\n")
open('/tmp/Caddyfile','w').write(re.search(r'```\n(\{\n\ton_demand.*?)```',r,re.S).group(1).replace('\t\ton_demand\n','\t\ton_demand\n\t\tissuer internal\n').replace('example-saas.com {','example-saas.com {\n\ttls internal',1))
open('tests/Feature/ReadmeTest.php','w').write('''<?php
namespace Tests\\Feature;
use App\\Models\\{Shop,User};
use Illuminate\\Support\\Facades\\Http;
class ReadmeTest extends \\Tests\\TestCase { use \\Illuminate\\Foundation\\Testing\\RefreshDatabase;
public function test_the_page(): void {
  Http::fake(['*' => Http::response(['Status'=>0,'Answer'=>[['name'=>'example.org.','type'=>6,'data'=>'x']]])]);
  $u=User::factory()->create(); Shop::create(['user_id'=>$u->id,'name'=>'Mona']);
  $this->actingAs($u)->post('https://example-saas.com/domains',['domain'=>'https://example.org/x'])->assertOk()->assertSee('example.org: waiting')->assertSee('example.org has no record yet')->assertSee('203.0.113.10')->assertSee('_verify')->assertSee('✗');
  $this->actingAs($u)->post('https://example-saas.com/domains',['domain'=>'www.example-saas.com'])->assertSessionHasErrors('domain');
  $this->assertSame(1, Shop::first()->customerDomains()->count());
}}
''')
P
for f in app/Models/*.php app/Http/Controllers/*.php routes/*.php; do php -l $f | grep -v '^No syntax'; done
vendor/bin/phpunit; echo "APPTESTS $?"
php artisan migrate --force 2>&1 | tail -6; php artisan schedule:list
cat > /tmp/seed.php <<'P'
<?php
require '/tmp/app/vendor/autoload.php'; $app = require '/tmp/app/bootstrap/app.php'; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$s = App\Models\Shop::create(['user_id' => 1, 'name' => 'Mona']);
$d = $s->customerDomains()->create(['name' => 'shop.example.com']); $d->forceFill(['connected_name' => $d->name, 'connected_at' => now(), 'checked_at' => now()])->save();
$s->customerDomains()->create(['name' => 'waiting.example.com']);
// the real DNS, through the real resolvers
foreach (['www.wikipedia.org', 'example.com', 'no-such-name-81723.com', 'no-such-name-81723.com.eg', 'www.cloudflare.com'] as $n) { $r = $s->customerDomains()->create(['name' => $n]); $r->checkDns(); echo 'REAL ', $r->messages()[0], ' ', $r->records[0]['host'] ?? '-', "\n"; $r->delete(); }
P
php /tmp/seed.php
php artisan customer-domains:check; echo "COMMAND $?"
php artisan config:cache > /dev/null; php artisan route:cache
php artisan serve --port 8000 > /tmp/serve.log 2>&1 & sleep 3
docker run -d --name caddy --network host -v /tmp/Caddyfile:/etc/caddy/Caddyfile caddy:2 > /dev/null; sleep 6
for h in example-saas.com shop.example.com waiting.example.com unknown.example.net; do
  echo "CADDY $h: $(curl -sk -m 15 --resolve $h:443:127.0.0.1 -w ' [%{http_code}]' https://$h/ || echo ' no certificate')"
done
docker logs caddy 2>&1 | grep -i 'error' | cut -c1-300 | head -4
