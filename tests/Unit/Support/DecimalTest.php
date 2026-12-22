<?php

namespace Tests\Unit\Support;

use App\Support\Decimal;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

class DecimalTest extends TestCase
{
    #[TestWith(['2.345', 2, '2.35'])]
    #[TestWith(['2.344', 2, '2.34'])]
    #[TestWith(['-2.345', 2, '-2.35'])]
    #[TestWith(['0.5', 0, '1'])]
    #[TestWith(['1.0005', 3, '1.001'])]
    public function test_format_rounds_half_away_from_zero(string $value, int $places, string $expected): void
    {
        $this->assertSame($expected, Decimal::format(Decimal::of($value), $places));
    }

    public function test_of_converts_floats_without_binary_noise(): void
    {
        $this->assertSame('0.300000000000', Decimal::add(Decimal::of(0.1), Decimal::of(0.2)));
    }

    public function test_division_by_zero_returns_zero(): void
    {
        $this->assertSame('0.000000000000', Decimal::div('5', '0'));
    }

    #[TestWith(['1e5'])]
    #[TestWith(['12abc'])]
    #[TestWith(['1,000'])]
    public function test_rejects_values_that_are_not_plain_decimals(string $value): void
    {
        $this->expectException(InvalidArgumentException::class);

        Decimal::of($value);
    }
}
