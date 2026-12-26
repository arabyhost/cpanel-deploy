<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

/** Asks the DNS. Put your own in its place for tests, or to ask another resolver. */
interface Dns
{
    /**
     * The values of the records at exactly this name; an empty list when there are none.
     *
     * @param 'A'|'AAAA'|'CNAME'|'SOA' $type
     *
     * @return list<string> addresses or names; for SOA the name of the zone
     *
     * @throws DnsSilent when there was no answer, which says nothing about the name
     */
    public function ask(string $name, string $type): array;
}
