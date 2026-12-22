<?php

namespace Tests\Unit\Support;

use App\Support\InvoiceFormatter;
use App\Support\SharedFiles;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class InvoiceFormatterTest extends TestCase
{
    /**
     * @return array<string, mixed>
     */
    private static function cases(): array
    {
        return json_decode((string) file_get_contents(SharedFiles::path('formatting-cases.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    /**
     * The same cases the editor's formatter is tested against, so screen and PDF agree.
     *
     * @return array<string, array{array<string, mixed>}>
     */
    public static function moneyCases(): array
    {
        $cases = [];
        foreach (self::cases()['money'] as $case) {
            $cases["{$case['currency']} {$case['formatting']['locale']} → {$case['expected']}"] = [$case];
        }

        return $cases;
    }

    /**
     * @return array<string, array{array<string, mixed>}>
     */
    public static function dateCases(): array
    {
        $cases = [];
        foreach (self::cases()['dates'] as $case) {
            $cases["{$case['formatting']['date_format']} {$case['formatting']['locale']}"] = [$case];
        }

        return $cases;
    }

    /**
     * @param  array<string, mixed>  $case
     */
    #[DataProvider('moneyCases')]
    public function test_formats_money_like_the_editor(array $case): void
    {
        $this->assertSame($case['expected'], (new InvoiceFormatter($case['currency'], $case['places'], $case['formatting']))->money($case['amount']));
    }

    /**
     * @param  array<string, mixed>  $case
     */
    #[DataProvider('dateCases')]
    public function test_formats_dates_like_the_editor(array $case): void
    {
        $this->assertSame($case['expected'], (new InvoiceFormatter('USD', 2, $case['formatting']))->date($case['date']));
    }

    public function test_keeps_every_digit_of_amounts_beyond_float_precision(): void
    {
        $this->assertSame('$999,999,999,999.9999', (new InvoiceFormatter('USD', 4, ['locale' => 'en-US']))->money('999999999999.9999'));
    }
}
