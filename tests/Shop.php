<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Tests;

use ArabyHost\CustomerDomains\HasCustomerDomains;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $title
 */
final class Shop extends Model
{
    use HasCustomerDomains;

    public $timestamps = false;

    protected $guarded = [];
}
