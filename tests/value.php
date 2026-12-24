<?php

// What is kept in one field, and settings in JSON: php tests/value.php

define('_JEXEC', 1);

require __DIR__ . '/../admin/src/Support/ArabicText.php';
require __DIR__ . '/../admin/src/Support/Value.php';

use ArabyHost\Component\Arabyhosttextrepair\Administrator\Support\ArabicText;
use ArabyHost\Component\Arabyhosttextrepair\Administrator\Support\Value;

$failed = 0;
$check  = static function (string $what, mixed $got, mixed $wanted) use (&$failed): void {
    if ($got !== $wanted) {
        $failed++;
        echo "FAILED $what\n   got    ", json_encode($got, JSON_UNESCAPED_UNICODE), "\n   wanted ", json_encode($wanted, JSON_UNESCAPED_UNICODE), "\n";
    }
};
$hurt = static fn (string $text, string $as = 'win1252') => ArabicText::damage($text, $as);

$good = 'اتصل بنا الآن';
$bad  = $hurt($good);

foreach (['win1252', 'win1256', 'dos720'] as $as) {
    $got = Value::fix($hurt($good, $as));
    $check("a text through $as", [$got['text'], $got['sure']], [$good, true]);
}

// Letters that another program lost are not there to put back: the owner has to look.
$got = Value::fix(str_replace($hurt('ي', 'win1256'), mb_substr($hurt('ي', 'win1256'), 0, 1) . '?', $hurt('صيانة العود', 'win1256')));
$check('lost letters are not certain', $got['sure'], false);
$check('one pair in good text is not damage', Value::fix('فقط، ثم حفظ؛ وانتهى'), null);
$check('good text', Value::fix('هذا النص سليم © « »'), null);
$check('French', Value::fix("Où est le garçon ? Déjà vu à l'été"), null);

$settings = static fn (string $text) => ['a' => $text, 'list' => [$text, 1.50, true, null], 'empty' => new stdClass(), 'url' => 'https://example.com/a?b=1', $bad => 'x'];

foreach ([0, JSON_UNESCAPED_UNICODE, JSON_UNESCAPED_SLASHES, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES, JSON_PRETTY_PRINT, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE] as $form) {
    $got = Value::fix(json_encode($settings($bad), $form | JSON_PRESERVE_ZERO_FRACTION));
    $check("settings written with $form", $got['text'] ?? null, json_encode($settings($good), $form | JSON_PRESERVE_ZERO_FRACTION));
}

$check('spaces and order stay', Value::fix('{ "b" : 1.0,  "a":"' . $bad . '" , "c" : [ ] }')['text'], '{ "b" : 1.0,  "a":"' . $good . '" , "c" : [ ] }');
$inner = static fn (string $text) => json_encode(['x' => json_encode(['y' => [$text]], JSON_UNESCAPED_UNICODE)]);
$check('settings inside settings', Value::fix($inner($bad))['text'], $inner($good));
$check('quotes and lines inside a text', json_decode(Value::fix(json_encode(['a' => "\"$bad\"\n\\ /", 'b' => '"a":']))['text'], true), ['a' => "\"$good\"\n\\ /", 'b' => '"a":']);
$check('settings with nothing damaged', Value::fix(json_encode($settings($good))), null);
$check("PHP's own format", Value::fix(serialize(['a' => $bad])), null);
$check('a text that only looks like settings', Value::fix('[' . $bad . ']')['text'], '[' . $good . ']');

$long  = json_encode(array_fill(0, 3000, ['title' => $bad, 'text' => str_repeat($bad . ' ', 40)]), JSON_UNESCAPED_UNICODE);
$check('long settings', Value::fix($long)['text'], json_encode(array_fill(0, 3000, ['title' => $good, 'text' => str_repeat($good . ' ', 40)]), JSON_UNESCAPED_UNICODE));

echo $failed ? "$failed failed\n" : "all passed\n";
exit($failed ? 1 : 0);
