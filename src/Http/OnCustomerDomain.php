<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Http;

use ArabyHost\CustomerDomains\CustomerDomain;
use ArabyHost\CustomerDomains\Settings;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Whose site is this? Lets a request through on a connected domain only, and answers 404 on every other host.
 *
 * The route then has the domain in `$request->customerDomain()`, and the customer in its `owner`.
 */
final readonly class OnCustomerDomain
{
    public function __construct(private Settings $settings)
    {
    }

    /**
     * @param Closure(Request): Response $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $domain = $this->settings->model()::serving($request->getHost());
        abort_if(! $domain instanceof CustomerDomain, 404);
        $request->attributes->set(CustomerDomain::class, $domain);

        return $next($request);
    }
}
