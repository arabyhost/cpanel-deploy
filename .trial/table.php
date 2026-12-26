<?php
// What the page of the README says, printed by the package
require getcwd() . '/vendor/autoload.php';
$t = new class ('x') extends \ArabyHost\CustomerDomains\Tests\TestCase { public function go() { $this->setUp();
  $d = $this->add('Mona'); $d->forceFill(['proof' => 'f3b1c7d25e8a49f0b6d4417a9c02e85b'])->save();
  $this->zones->set(['shop.example.com' => self::RIGHT]); $d->checkDns();
  foreach ($d->messages() as $m) { echo "TABLE> $m\n>\n"; }
  echo "TABLE| Type | Host | Value | |\nTABLE| --- | --- | --- | --- |\n";
  foreach ($d->records as $r) { echo "TABLE| $r[type] | `$r[host]` | `$r[value]` | ", $r['ok'] ? '✓' : '✗', " |\n"; }
} };
$t->go();
