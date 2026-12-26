<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/**
 * For the model that owns the domains, such as a shop: `$shop->customerDomains()->create(['name' => 'shop.example.com'])`.
 *
 * @phpstan-require-extends Model
 */
trait HasCustomerDomains
{
    /**
     * @return MorphMany<CustomerDomain, $this>
     */
    public function customerDomains(): MorphMany
    {
        return $this->morphMany(app(Settings::class)->model(), 'owner');
    }
}
