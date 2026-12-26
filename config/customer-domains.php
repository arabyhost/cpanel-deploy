<?php

return [

    // What a customer points a subdomain to, with a CNAME record: customers.example-saas.com
    'target' => env('CUSTOMER_DOMAINS_TARGET', ''),

    // The addresses of your server, for a domain without a subdomain, which cannot hold a CNAME.
    'addresses' => array_filter(explode(',', (string) env('CUSTOMER_DOMAINS_ADDRESSES', ''))),

    // Your own names. No customer can connect them, nor anything under them.
    'own' => array_filter([parse_url((string) env('APP_URL', ''), PHP_URL_HOST)]),

    // The model of a customer's domain. Extend the package's own to add something to it.
    'model' => ArabyHost\CustomerDomains\CustomerDomain::class,

    // The name in front of the TXT record that proves the domain is theirs: _verify.shop.example.com
    'proof_label' => '_verify',

    // Who creates your certificates, such as letsencrypt.org. The check then also finds CAA records that refuse it.
    'certificate_authority' => [],

    // Days for which a connected domain that stopped leading to you is still served.
    'release_after' => 14,

    // Seconds for which the owner of a host name is remembered, in your default cache.
    'cache_seconds' => 30,

    // DNS over HTTPS, in the JSON form these two speak. The second is asked when the first does not answer.
    'resolvers' => ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'],

    // Seconds to wait for each of them.
    'timeout' => 5,

];
