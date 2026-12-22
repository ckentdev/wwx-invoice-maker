<?php

namespace App\Support\Layout;

use App\Support\SharedFiles;

/**
 * The invoice layout contract shared with the frontend: shared/layout-spec.json (allowed types, fonts and limits)
 * and shared/default-layout.json (the layout new invoices start with).
 */
final class LayoutSpec
{
    /** @var array<string, mixed>|null */
    private static ?array $spec = null;

    /** @var array<string, mixed>|null */
    private static ?array $defaultLayout = null;

    private function __construct() {}

    /**
     * @return array<string, mixed>
     */
    public static function spec(): array
    {
        return self::$spec ??= self::read('layout-spec.json');
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultLayout(): array
    {
        return self::$defaultLayout ??= self::read('default-layout.json');
    }

    /**
     * Page width and height in millimetres for a size and orientation.
     *
     * @return array{float, float}
     */
    public static function pageDimensions(string $size, string $orientation): array
    {
        $page = self::spec()['pageSizes'][$size];
        $width = (float) $page['width'];
        $height = (float) $page['height'];

        return $orientation === 'landscape' ? [$height, $width] : [$width, $height];
    }

    /**
     * @return array<string, mixed>
     */
    private static function read(string $file): array
    {
        return json_decode((string) file_get_contents(SharedFiles::path($file)), true, flags: JSON_THROW_ON_ERROR);
    }
}
