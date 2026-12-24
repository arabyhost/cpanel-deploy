<?php

// The repair itself, against what the JavaScript library answers: php tests/engine.php

define('_JEXEC', 1);

require __DIR__ . '/../admin/src/Support/ArabicText.php';

use ArabyHost\Component\Arabyhosttextrepair\Administrator\Support\ArabicText;

$cases  = json_decode(file_get_contents(__DIR__ . '/cases.json'), true, 512, JSON_THROW_ON_ERROR);
$failed = 0;

foreach ($cases as $case) {
    $got = ArabicText::fix($case['in']);

    if ([$got['text'], $got['steps'], $got['guessed']] !== [$case['out'], $case['steps'], $case['guessed']]) {
        $failed++;
        echo 'FAILED ', json_encode($case, JSON_UNESCAPED_UNICODE), "\n   got ", json_encode($got, JSON_UNESCAPED_UNICODE), "\n";
    }
}

echo $failed ? "$failed of " . count($cases) . " failed\n" : count($cases) . " passed\n";
exit($failed ? 1 : 0);
