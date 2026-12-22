<?php

namespace App\Support;

/**
 * Locates shared/, the JSON contract the API shares with the frontend. In the monorepo it sits next to the Laravel
 * app (api/../shared); a deployment that ships the app on its own keeps it inside the app (shared/).
 */
final class SharedFiles
{
    private function __construct() {}

    public static function path(string $file = ''): string
    {
        $app = dirname(__DIR__, 2);
        $directory = is_dir("{$app}/shared") ? "{$app}/shared" : dirname($app).'/shared';

        return $file === '' ? $directory : "{$directory}/{$file}";
    }
}
