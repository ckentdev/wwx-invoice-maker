<?php

namespace App\Support;

use InvalidArgumentException;

/**
 * Decimal arithmetic on numeric strings (bcmath), so money never passes through a float.
 *
 * Intermediate results keep {@see self::SCALE} places and are truncated toward zero, exactly as bcmath does;
 * the frontend mirror in web/src/lib/decimal.ts truncates the same way so both sides agree to the cent.
 */
final class Decimal
{
    public const SCALE = 12;

    private function __construct() {}

    /**
     * Canonical numeric string for an input value.
     */
    public static function of(string|int|float|null $value): string
    {
        if ($value === null || $value === '') {
            return '0';
        }

        if (is_float($value)) {
            $value = rtrim(rtrim(sprintf('%.10F', $value), '0'), '.');
        }

        $value = trim((string) $value);

        if (! preg_match('/^-?\d+(\.\d+)?$/', $value)) {
            throw new InvalidArgumentException("Not a decimal number: [{$value}].");
        }

        return bcadd($value, '0', self::SCALE);
    }

    public static function add(string $a, string $b): string
    {
        return bcadd($a, $b, self::SCALE);
    }

    public static function sub(string $a, string $b): string
    {
        return bcsub($a, $b, self::SCALE);
    }

    public static function mul(string $a, string $b): string
    {
        return bcmul($a, $b, self::SCALE);
    }

    public static function div(string $a, string $b): string
    {
        return bccomp($b, '0', self::SCALE) === 0 ? bcadd('0', '0', self::SCALE) : bcdiv($a, $b, self::SCALE);
    }

    /**
     * Round half away from zero to the given number of places.
     */
    public static function round(string $value, int $places): string
    {
        $half = '0.'.str_repeat('0', $places).'5';

        $rounded = bccomp($value, '0', self::SCALE) >= 0
            ? bcadd($value, $half, $places)
            : bcsub($value, $half, $places);

        return bcadd($rounded, '0', self::SCALE);
    }

    /**
     * Drop digits beyond the given number of places (toward zero).
     */
    public static function truncate(string $value, int $places): string
    {
        return bcadd(bcadd($value, '0', $places), '0', self::SCALE);
    }

    public static function compare(string $a, string $b): int
    {
        return bccomp($a, $b, self::SCALE);
    }

    public static function min(string $a, string $b): string
    {
        return self::compare($a, $b) <= 0 ? $a : $b;
    }

    public static function max(string $a, string $b): string
    {
        return self::compare($a, $b) >= 0 ? $a : $b;
    }

    /**
     * @param  iterable<string>  $values
     */
    public static function sum(iterable $values): string
    {
        $total = self::of(0);

        foreach ($values as $value) {
            $total = self::add($total, $value);
        }

        return $total;
    }

    /**
     * The shortest form of a value: "12.500000" → "12.5", "7.0" → "7".
     */
    public static function trim(string $value): string
    {
        $value = self::of($value);

        return str_contains($value, '.') ? rtrim(rtrim($value, '0'), '.') : $value;
    }

    /**
     * Fixed-point string with exactly the given number of places, e.g. "12.50".
     */
    public static function format(string $value, int $places): string
    {
        return bcadd(self::round($value, $places), '0', $places);
    }
}
