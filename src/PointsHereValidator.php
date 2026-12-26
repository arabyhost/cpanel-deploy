<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

use yii\base\InvalidConfigException;
use yii\validators\Validator;

/**
 * Accepts a domain only when its DNS leads to this application, and otherwise names the record that is missing.
 *
 * ```php
 * ['domain', DomainValidator::class],
 * ['domain', PointsHereValidator::class, 'target' => 'customers.example-saas.com', 'addresses' => ['203.0.113.10']],
 * ```
 */
class PointsHereValidator extends Validator
{
    /** The name that customers point a subdomain to. */
    public string $target = '';

    /** @var string[] the IP addresses of this application, for domains without a subdomain */
    public array $addresses = [];

    /** Another way to ask the DNS than the server's own resolver. */
    public ?Dns $dns = null;

    /** For a name without any address. */
    public ?string $noRecord = null;

    /** For a name whose old address is still there, next to the right one. */
    public ?string $halfElsewhere = null;

    /** For the moment when the DNS does not answer. The domain is not accepted unchecked. */
    public ?string $silent = null;

    private ?Destination $destination = null;

    public function init(): void
    {
        parent::init();
        $this->message ??= Words::say('{name} leads to another server ({found}). Change its record to: {record}');
        $this->noRecord ??= Words::say('{name} has no address yet. Add this record at your DNS provider: {record}');
        $this->halfElsewhere ??= Words::say('{name} leads to us and to another server at once ({found}). Delete the old record.');
        $this->silent ??= Words::say('The DNS did not answer. Try again in a minute.');
        try {
            $this->destination = new Destination($this->target, $this->addresses, $this->dns ?? new SystemDns());
        } catch (\InvalidArgumentException $e) {
            throw new InvalidConfigException(static::class . ': ' . $e->getMessage(), 0, $e);
        }
    }

    /**
     * @param mixed $value
     *
     * @return array{string, array<string, string>}|null
     */
    protected function validateValue($value): ?array
    {
        $destination = $this->destination ?? throw new InvalidConfigException('init() did not run.');
        try {
            $name = DomainName::clean(is_string($value) ? $value : '');
            $answer = $destination->check($name);
            if ($answer['problem'] === null) {
                return null;
            }

            return [(string) match ($answer['problem']) {
                Destination::NO_RECORD => $this->noRecord,
                Destination::ELSEWHERE => $this->message,
                Destination::HALF_ELSEWHERE => $this->halfElsewhere,
            }, [
                'name' => DomainName::readable($name),
                'found' => implode(', ', array_slice($answer['found'], 0, 3)),
                'record' => implode(', ', array_map(
                    static fn (array $record): string => "$record[host] $record[type] $record[value]",
                    $destination->records($name),
                )),
            ]];
        } catch (BadName) {
            return [Words::say('This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.'), []];
        } catch (DnsSilent) {
            return [(string) $this->silent, []];
        }
    }
}
