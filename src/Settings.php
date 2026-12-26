<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains;

use Illuminate\Contracts\Config\Repository;
use LogicException;

/** config/customer-domains.php, checked. */
final readonly class Settings
{
    public function __construct(private Repository $config)
    {
    }

    public function target(): string
    {
        return $this->names('target')[0] ?? '';
    }

    /**
     * An option that takes one name or several.
     *
     * @return list<string>
     */
    public function names(string $option): array
    {
        $names = [];
        foreach ((array) $this->config->get("customer-domains.$option") as $name) {
            if (is_string($name) && trim($name, " \t.") !== '') {
                $names[] = strtolower(trim($name, " \t."));
            }
        }

        return $names;
    }

    /**
     * @return list<string>
     */
    public function resolvers(): array
    {
        return array_values(array_filter((array) $this->config->get('customer-domains.resolvers'), is_string(...)));
    }

    /**
     * What no customer may connect.
     *
     * @return list<string>
     */
    public function reserved(): array
    {
        return [...$this->names('own'), ...$this->names('target')];
    }

    public function number(string $option): int
    {
        $value = $this->config->get("customer-domains.$option");

        return is_numeric($value) && $value > 0 ? (int) $value : throw new LogicException("customer-domains.$option must be a number above 0.");
    }

    /**
     * @return class-string<CustomerDomain>
     */
    public function model(): string
    {
        $model = $this->config->get('customer-domains.model');

        return is_string($model) && is_a($model, CustomerDomain::class, true)
            ? $model
            : throw new LogicException('customer-domains.model must be ' . CustomerDomain::class . ' or a class that extends it.');
    }
}
