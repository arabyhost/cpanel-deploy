<?php

return [
    // While the domain is typed
    'empty' => 'Type a domain name.',
    'address' => 'This is a server address. Type a domain name, such as shop.example.com.',
    'one_word' => 'The name has no ending. Type it in full, such as shop.example.com.',
    'private' => 'This name works only inside a private network.',
    'invalid' => 'This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.',
    'reserved' => 'This name belongs to us. Type a domain of your own.',

    // While it waits for its records
    'not_registered' => ':name is not registered, or its nameservers are not set yet.',
    'no_record' => ':name has no record yet. Add the one below at your DNS provider.',
    'other_server' => ':name leads to another server (:found). Change its record to the one below.',
    'old_address_left' => ':name leads to us and to another server at once (:found). Delete the old record.',
    'old_ipv6_left' => ':name still has an old AAAA record (:found), so part of the visitors reach the old server. Delete it.',
    'behind_cloudflare' => 'Cloudflare answers for :name and hides where it leads. If its record is yours, set it to "DNS only".',
    'proof_missing' => 'Add the TXT record below, to show that :name is yours.',
    'proof_differs' => 'The TXT record of :name holds another value. Copy the one below again.',
    'certificate_blocked' => 'The CAA records of :name do not let us create its security certificate. Add the CAA record below.',
];
