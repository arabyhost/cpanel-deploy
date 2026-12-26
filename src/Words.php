<?php

declare(strict_types=1);

namespace ArabyHost\Yii2\Domains;

use Yii;
use yii\i18n\PhpMessageSource;

/** The sentences of this package, in the language of the application. */
final class Words
{
    public const CATEGORY = 'arabyhost/domains';

    /**
     * The sentence in the application's language, with its {name} and {record} still in it: the validator fills them.
     */
    public static function say(string $sentence): string
    {
        $app = Yii::$app;
        if ($app === null) {
            return $sentence;
        }
        // Your own translations for this category, set in the configuration, come first.
        $app->getI18n()->translations[self::CATEGORY] ??= [
            'class' => PhpMessageSource::class,
            'basePath' => dirname(__DIR__) . '/messages',
            'fileMap' => [self::CATEGORY => 'domains.php'],
        ];

        return Yii::t(self::CATEGORY, $sentence);
    }
}
