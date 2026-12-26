<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains\Tests;

use yii\base\Model;

final class ShopForm extends Model
{
    public mixed $domain = null;

    /** @var list<array<int|string, mixed>> */
    public static array $rules = [];

    public function rules(): array
    {
        return self::$rules;
    }

    /**
     * @param list<array<int|string, mixed>> $rules
     */
    public static function check(mixed $typed, array $rules): self
    {
        self::$rules = array_map(static fn (array $rule): array => ['domain', ...$rule], $rules);
        $form = new self(['domain' => $typed]);
        $form->validate();

        return $form;
    }
}
