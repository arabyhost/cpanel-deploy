<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Rules;

use ArabyHost\CustomerDomains\BadName;
use ArabyHost\CustomerDomains\DomainName;
use ArabyHost\CustomerDomains\Settings;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\ValidatorAwareRule;
use Illuminate\Validation\Validator;

/**
 * A domain the way people type it. The validated data holds the plain name: `https://Shop.Example.com/` becomes
 * `shop.example.com`. Your own names are refused.
 */
final class Domain implements ValidationRule, ValidatorAwareRule
{
    private ?Validator $validator = null;

    /**
     * @param \Illuminate\Contracts\Validation\Validator $validator
     */
    public function setValidator($validator): static
    {
        $this->validator = $validator instanceof Validator ? $validator : null;

        return $this;
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        try {
            $name = DomainName::clean(is_string($value) ? $value : "\0");
        } catch (BadName $e) {
            $fail("customer-domains::messages.$e->reason")->translate();

            return;
        }
        if (DomainName::isUnder($name, app(Settings::class)->reserved())) {
            // Nobody may connect "admin.example-saas.com" as "their" domain.
            $fail('customer-domains::messages.reserved')->translate();
        } else {
            $this->validator?->setValue($attribute, $name);
        }
    }
}
