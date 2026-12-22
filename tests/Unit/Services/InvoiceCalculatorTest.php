<?php

namespace Tests\Unit\Services;

use App\Services\InvoiceCalculator;
use App\Support\SharedFiles;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class InvoiceCalculatorTest extends TestCase
{
    /**
     * The same hand-computed cases the frontend preview is tested against.
     *
     * @return array<string, array{array<string, mixed>}>
     */
    public static function sharedCases(): array
    {
        $file = json_decode((string) file_get_contents(SharedFiles::path('calculation-cases.json')), true, flags: JSON_THROW_ON_ERROR);

        $cases = [];
        foreach ($file['cases'] as $case) {
            $cases[$case['name']] = [$case];
        }

        return $cases;
    }

    /**
     * @param  array<string, mixed>  $case
     */
    #[DataProvider('sharedCases')]
    public function test_matches_the_shared_hand_computed_case(array $case): void
    {
        $result = (new InvoiceCalculator)->calculate($case['lines'], $case['charges'], $case['options']);

        $this->assertSame($case['expected']['lines'], $result['lines']);
        $this->assertSame($case['expected']['totals'], $result['totals']);
        if (isset($case['expected']['charges'])) {
            $this->assertSame($case['expected']['charges'], $result['charges']);
        }
        if (isset($case['expected']['tax_breakdown'])) {
            $this->assertSame($case['expected']['tax_breakdown'], $result['tax_breakdown']);
        }
    }

    public function test_allocated_shares_always_sum_to_the_amount(): void
    {
        $shares = InvoiceCalculator::allocate('100.00', ['1', '1', '1'], 2);

        $this->assertSame(['33.340000000000', '33.330000000000', '33.330000000000'], $shares);
    }

    public function test_allocation_with_no_weight_returns_zero_shares(): void
    {
        $this->assertSame(['0.000000000000', '0.000000000000'], InvoiceCalculator::allocate('5.00', ['0', '0'], 2));
    }

    public function test_accepts_float_and_integer_inputs_without_float_error(): void
    {
        $result = (new InvoiceCalculator)->calculate(
            [['quantity' => 3, 'unit_price' => 0.1]],
            [],
            ['decimal_places' => 2, 'tax_mode' => 'exclusive'],
        );

        $this->assertSame('0.30', $result['totals']['grand_total']);
    }
}
