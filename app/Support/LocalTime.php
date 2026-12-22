<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * A moment as the user reads it: in their time zone, with the zone named, e.g. "Nov 3, 2026 09:00 (Asia/Manila)".
 */
final class LocalTime
{
    public static function format(CarbonInterface $at, ?string $timezone): string
    {
        $zone = $timezone ?: 'UTC';

        return CarbonImmutable::instance($at)->setTimezone($zone)->format('M j, Y H:i')." ({$zone})";
    }
}
