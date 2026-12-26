<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

use ArabyHost\CustomerDomains\Dns\DnsUnavailable;
use ArabyHost\CustomerDomains\Events\DomainConnected;
use ArabyHost\CustomerDomains\Events\DomainFailing;
use ArabyHost\CustomerDomains\Events\DomainReleased;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * A domain that a customer wants to use, or uses.
 *
 * @property int $id
 * @property string $name the plain name, such as shop.example.com or xn--pgbep1f.com
 * @property string|null $connected_name the same name while it is connected
 * @property string $proof the value of the TXT record that shows the domain is theirs
 * @property list<array{type: string, host: string, name: string, value: string, ok: bool}>|null $records
 * @property list<array{code: string, found: list<string>}>|null $problems
 * @property Carbon|null $checked_at
 * @property Carbon|null $connected_at
 * @property Carbon|null $failing_since
 * @property Carbon $created_at
 * @property-read string $readable_name
 * @property-read Model|null $owner
 */
class CustomerDomain extends Model
{
    protected $table = 'customer_domains';

    /** @var list<string> */
    protected $fillable = ['name'];

    protected static function booted(): void
    {
        static::creating(static function (self $domain): void {
            $domain->proof ??= self::newProof();
        });
        static::updating(static function (self $domain): void {
            // Another name is another domain: what was proved for the old one says nothing about it.
            if ($domain->isDirty('name')) {
                $old = $domain->getRawOriginal('name');
                $domain->forceFill([
                    'connected_name' => null, 'connected_at' => null, 'failing_since' => null, 'checked_at' => null,
                    'records' => null, 'problems' => null, 'proof' => self::newProof(),
                ]);
                Cache::forget(self::cacheKey(is_string($old) ? $old : ''));
            }
        });
        static::deleted(static function (self $domain): void {
            Cache::forget(self::cacheKey($domain->name));
        });
    }

    /**
     * The connected domain behind a host name, or null. The answer is remembered for some seconds, also when it is null.
     */
    public static function serving(string $host): ?static
    {
        try {
            $name = DomainName::clean($host);
        } catch (BadName) {
            return null;
        }
        $key = Cache::remember(
            self::cacheKey($name),
            app(Settings::class)->number('cache_seconds'),
            static fn (): mixed => static::query()->where('connected_name', $name)->first()?->getKey() ?? false,
        );

        return $key === false ? null : static::query()->whereKey($key)->where('connected_name', $name)->first();
    }

    /**
     * Whom the domain belongs to.
     *
     * @return MorphTo<Model, $this>
     */
    public function owner(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * @param Builder<static> $query
     */
    public function scopeConnected(Builder $query): void
    {
        $query->whereNotNull('connected_name');
    }

    public function isConnected(): bool
    {
        return $this->connected_name !== null;
    }

    /**
     * What is wrong, one sentence for each problem, in the language of the application.
     *
     * @return list<string>
     */
    public function messages(): array
    {
        return array_map(fn (array $problem): string => __("customer-domains::messages.$problem[code]", [
            'name' => $this->readable_name,
            'found' => implode(', ', array_slice($problem['found'], 0, 3)),
        ]), $this->problems ?? []);
    }

    /**
     * Asks the DNS, keeps the answer, and connects the domain when nothing is missing.
     *
     * @return bool whether the domain is connected now
     *
     * @throws DnsUnavailable when nobody answered, which changes nothing
     */
    public function checkDns(): bool
    {
        if ($this->isDirty('name')) {
            $this->save(); // so that a new name is never checked with the proof of the old one
        }
        // Proved once is enough: customers tidy up their DNS, and the domain still leads here.
        $found = app(Comparison::class)->compare($this->name, $this->isConnected() ? '' : $this->proof);
        $this->forceFill(['records' => $found->records, 'problems' => $found->problems, 'checked_at' => now()]);

        if ($found->problems === []) {
            $this->failing_since = null;
            $this->isConnected() ? $this->save() : $this->connect();
        } elseif ($this->isConnected() && $this->failing_since === null) {
            $this->failing_since = now();
            $this->save();
            DomainFailing::dispatch($this);
        } elseif ($this->isConnected() && $this->failing_since <= now()->subDays(app(Settings::class)->number('release_after'))) {
            $this->release();
        } else {
            $this->save();
        }

        return $this->isConnected();
    }

    /** Stops serving the domain. Connecting it again needs a new proof. */
    public function release(): void
    {
        $this->forceFill(['connected_name' => null, 'connected_at' => null, 'failing_since' => null, 'proof' => self::newProof()])->save();
        Cache::forget(self::cacheKey($this->name));
        DomainReleased::dispatch($this);
    }

    private function connect(): void
    {
        $isNew = $this->getConnection()->transaction(function (): bool {
            $rows = static::query()->where('name', $this->name)->lockForUpdate()->get();
            $itself = $rows->first(fn (self $row): bool => $row->is($this));
            if ($itself === null) {
                return false; // deleted while the DNS was asked
            }
            // The proof is new, so whoever had the domain before no longer controls it.
            $rows->filter(fn (self $row): bool => $row->isConnected() && ! $row->is($this))->each(static fn (self $row) => $row->release());
            $this->forceFill(['connected_name' => $this->name, 'connected_at' => $itself->connected_at ?? now()])->save();

            return ! $itself->isConnected();
        });
        Cache::forget(self::cacheKey($this->name));
        if ($isNew) {
            DomainConnected::dispatch($this);
        }
    }

    /**
     * @return Attribute<string, string>
     */
    protected function name(): Attribute
    {
        return Attribute::set(static fn (string $value): string => DomainName::clean($value));
    }

    /**
     * The name as its owner reads it: متجر.com
     *
     * @return Attribute<string, never>
     */
    protected function readableName(): Attribute
    {
        return Attribute::get(fn (): string => DomainName::readable($this->name));
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'records' => 'array',
            'problems' => 'array',
            'checked_at' => 'datetime',
            'connected_at' => 'datetime',
            'failing_since' => 'datetime',
        ];
    }

    private static function newProof(): string
    {
        return bin2hex(random_bytes(16));
    }

    private static function cacheKey(string $name): string
    {
        return 'customer-domains:' . sha1($name);
    }
}
