<?php

declare(strict_types=1);

namespace ArabyHost\CustomerDomains\Http;

use ArabyHost\CustomerDomains\Settings;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Caddy asks here before it creates a certificate (`on_demand_tls { ask … }`): 200 when the domain is connected. */
final readonly class AskController
{
    public function __construct(private Settings $settings)
    {
    }

    public function __invoke(Request $request): Response
    {
        $name = $request->query('domain');
        $domain = is_string($name) ? $this->settings->model()::serving($name) : null;

        return new Response($domain === null ? 'Unknown domain' : '', $domain === null ? 404 : 200, ['Content-Type' => 'text/plain']);
    }
}
