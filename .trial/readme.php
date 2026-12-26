<?php
// Every php block of the README must at least be PHP: as a file, as the inside of an array, or of a class.
preg_match_all('/```php\n(.*?)```/s', file_get_contents($argv[1]), $blocks);
foreach ($blocks[1] as $i => $code) {
    $ok = false;
    foreach (["<?php\n$code", "<?php return [\n$code\n];", "<?php class A$i {\n$code\n}"] as $try) {
        file_put_contents('/tmp/block.php', str_starts_with($code, '<?php') ? $code : $try);
        exec('php -l /tmp/block.php 2>&1', $out, $status);
        if ($status === 0) { $ok = true; break; }
    }
    echo 'README block ', $i + 1, $ok ? " is PHP\n" : " IS BROKEN\n$code\n";
}
