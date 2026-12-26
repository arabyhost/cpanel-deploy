<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

use yii\validators\Validator;

/**
 * Takes a domain the way people type it and leaves the plain name in the model.
 *
 * ```php
 * ['domain', DomainValidator::class, 'reserved' => ['example-saas.com']],
 * ```
 */
class DomainValidator extends Validator
{
    /** @var string[] your own names. Neither they nor anything under them is accepted. */
    public array $reserved = [];

    /** Whether the plain name replaces what was typed: `https://متجر.com/` becomes `xn--pgbep1f.com`. */
    public bool $replace = true;

    /** For an IP address. */
    public ?string $address = null;

    /** For a name of one word, such as `shop`. */
    public ?string $oneWord = null;

    /** For a name that works inside a network only, such as `printer.local`. */
    public ?string $private = null;

    /** For one of the {@see $reserved} names. */
    public ?string $own = null;

    public function init(): void
    {
        parent::init();
        $this->message ??= Words::say('This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.');
        $this->address ??= Words::say('This is a server address. Type a domain name, such as shop.example.com.');
        $this->oneWord ??= Words::say('The name has no ending. Type it in full, such as shop.example.com.');
        $this->private ??= Words::say('This name works only inside a private network.');
        $this->own ??= Words::say('This name belongs to us. Type a domain of your own.');
    }

    public function validateAttribute($model, $attribute): void
    {
        $value = $model->$attribute;
        $error = $this->validateValue($value);
        if ($error !== null) {
            $this->addError($model, $attribute, $error[0], $error[1]);
        } elseif ($this->replace && is_string($value)) {
            $model->$attribute = DomainName::clean($value);
        }
    }

    /**
     * @param mixed $value
     *
     * @return array{string, array<string, string>}|null
     */
    protected function validateValue($value): ?array
    {
        try {
            $name = DomainName::clean(is_string($value) ? $value : '');
        } catch (BadName $e) {
            return [(string) match ($e->reason) {
                BadName::ADDRESS => $this->address,
                BadName::ONE_WORD => $this->oneWord,
                BadName::PRIVATE => $this->private,
                default => $this->message,
            }, []];
        }

        return DomainName::isUnder($name, $this->reserved) ? [(string) $this->own, []] : null;
    }
}
