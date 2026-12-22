<?php

namespace App\Services;

use App\Enums\DiscountApplies;
use App\Enums\DiscountType;
use App\Enums\TaxMode;
use App\Support\Decimal;

/**
 * The authoritative invoice arithmetic. Every amount is rounded half away from zero to the invoice's
 * decimal places at the step where it is produced:
 *
 *  1. line subtotal = quantity × unit price
 *  2. line discount: a percentage of the subtotal or a fixed amount, never more than the subtotal
 *  3. line total (net) = subtotal − line discount
 *  4. invoice discount: a percentage or fixed amount of the base, never more than the base.
 *     Before tax it is spread over the lines in proportion to their net (largest remainder) and lowers each
 *     line's taxable amount; after tax it comes off the total and does not change tax.
 *  5. tax: exclusive adds rate% on top; inclusive extracts rate/(100+rate) from an amount that already holds it
 *  6. extra charges: an amount with an optional tax rate, taxed in the same mode
 *  7. grand total = subtotal − discounts + extra charges, plus tax when tax is exclusive
 *  8. tax breakdown: per non-zero rate, the taxable amount excluding tax (after any invoice discount share)
 *     and the tax on it, ordered by rate
 *
 * web/src/lib/invoice-calc.ts mirrors these rules for the live preview; the two are checked against the same
 * cases in shared/calculation-cases.json.
 */
class InvoiceCalculator
{
    /**
     * @param  list<array{quantity: string|int|float, unit_price: string|int|float, discount_type?: DiscountType|string|null, discount_value?: string|int|float|null, tax_rate?: string|int|float|null}>  $lines
     * @param  list<array{amount: string|int|float, tax_rate?: string|int|float|null}>  $charges
     * @param  array{decimal_places: int, tax_mode: TaxMode|string, invoice_discount_type?: DiscountType|string|null, invoice_discount_value?: string|int|float|null, discount_applies?: DiscountApplies|string|null}  $options
     * @return array{
     *     lines: list<array{line_subtotal: string, line_discount: string, line_tax: string, line_total: string}>,
     *     charges: list<array{amount: string, tax: string}>,
     *     totals: array{subtotal: string, line_discount_total: string, invoice_discount: string, discount_total: string, tax_total: string, extra_charges_total: string, grand_total: string},
     *     tax_breakdown: list<array{rate: string, taxable: string, tax: string}>
     * }
     */
    public function calculate(array $lines, array $charges, array $options): array
    {
        $places = $options['decimal_places'];
        $taxMode = TaxMode::from(self::value($options['tax_mode']));
        $applies = DiscountApplies::from(self::value($options['discount_applies'] ?? DiscountApplies::BeforeTax));
        $round = fn (string $value): string => Decimal::round($value, $places);

        $computed = [];
        foreach ($lines as $line) {
            $subtotal = $round(Decimal::mul(Decimal::of($line['quantity']), Decimal::of($line['unit_price'])));
            $discount = Decimal::min($this->discount($line['discount_type'] ?? null, $line['discount_value'] ?? null, $subtotal, $places), $subtotal);
            $computed[] = [
                'subtotal' => $subtotal,
                'discount' => $discount,
                'net' => Decimal::sub($subtotal, $discount),
                'rate' => Decimal::of($line['tax_rate'] ?? 0),
            ];
        }

        $nets = array_column($computed, 'net');
        $netTotal = Decimal::sum($nets);
        $taxOnNets = array_map(fn (array $line): string => $this->tax($line['net'], $line['rate'], $taxMode, $places), $computed);

        $base = $applies === DiscountApplies::AfterTax && $taxMode === TaxMode::Exclusive
            ? Decimal::add($netTotal, Decimal::sum($taxOnNets))
            : $netTotal;
        $invoiceDiscount = Decimal::min(
            $this->discount($options['invoice_discount_type'] ?? null, $options['invoice_discount_value'] ?? null, $base, $places),
            $base,
        );

        $lineTaxes = $taxOnNets;
        $taxedAmounts = $nets;
        if ($applies === DiscountApplies::BeforeTax && Decimal::compare($invoiceDiscount, '0') > 0) {
            $shares = self::allocate($invoiceDiscount, $nets, $places);
            foreach ($computed as $index => $line) {
                $taxedAmounts[$index] = Decimal::sub($line['net'], $shares[$index]);
                $lineTaxes[$index] = $this->tax($taxedAmounts[$index], $line['rate'], $taxMode, $places);
            }
        }

        $chargeResults = array_map(function (array $charge) use ($round, $taxMode, $places): array {
            $amount = $round(Decimal::of($charge['amount']));

            return ['amount' => $amount, 'tax' => $this->tax($amount, Decimal::of($charge['tax_rate'] ?? 0), $taxMode, $places)];
        }, $charges);

        $subtotal = Decimal::sum(array_column($computed, 'subtotal'));
        $lineDiscountTotal = Decimal::sum(array_column($computed, 'discount'));
        $discountTotal = Decimal::add($lineDiscountTotal, $invoiceDiscount);
        $taxTotal = Decimal::add(Decimal::sum($lineTaxes), Decimal::sum(array_column($chargeResults, 'tax')));
        $extraTotal = Decimal::sum(array_column($chargeResults, 'amount'));

        $grandTotal = Decimal::add(Decimal::sub($subtotal, $discountTotal), $extraTotal);
        if ($taxMode === TaxMode::Exclusive) {
            $grandTotal = Decimal::add($grandTotal, $taxTotal);
        }

        $format = fn (string $value): string => Decimal::format($value, $places);

        // Group by rate; inclusive amounts already hold their tax, so the taxable amount is what is left without it.
        $groups = [];
        $taxed = array_merge(
            array_map(fn (array $line, string $amount, string $tax): array => [$line['rate'], $amount, $tax], $computed, $taxedAmounts, $lineTaxes),
            array_map(fn (array $charge, array $result): array => [Decimal::of($charge['tax_rate'] ?? 0), $result['amount'], $result['tax']], $charges, $chargeResults),
        );
        foreach ($taxed as [$rate, $amount, $tax]) {
            if (Decimal::compare($rate, '0') === 0) {
                continue;
            }
            $key = Decimal::trim($rate);
            $taxable = $taxMode === TaxMode::Inclusive ? Decimal::sub($amount, $tax) : $amount;
            $groups[$key] = [
                'rate' => $key,
                'taxable' => Decimal::add($groups[$key]['taxable'] ?? '0', $taxable),
                'tax' => Decimal::add($groups[$key]['tax'] ?? '0', $tax),
            ];
        }
        uasort($groups, fn (array $a, array $b): int => Decimal::compare($a['rate'], $b['rate']));

        return [
            'lines' => array_map(fn (array $line, string $tax): array => [
                'line_subtotal' => $format($line['subtotal']),
                'line_discount' => $format($line['discount']),
                'line_tax' => $format($tax),
                'line_total' => $format($line['net']),
            ], $computed, $lineTaxes),
            'charges' => array_map(fn (array $charge): array => [
                'amount' => $format($charge['amount']),
                'tax' => $format($charge['tax']),
            ], $chargeResults),
            'totals' => [
                'subtotal' => $format($subtotal),
                'line_discount_total' => $format($lineDiscountTotal),
                'invoice_discount' => $format($invoiceDiscount),
                'discount_total' => $format($discountTotal),
                'tax_total' => $format($taxTotal),
                'extra_charges_total' => $format($extraTotal),
                'grand_total' => $format($grandTotal),
            ],
            'tax_breakdown' => array_values(array_map(fn (array $group): array => [
                'rate' => $group['rate'],
                'taxable' => $format($group['taxable']),
                'tax' => $format($group['tax']),
            ], $groups)),
        ];
    }

    /**
     * Split an amount over weights so the shares sum to it exactly: each share is truncated to the given
     * places, then the leftover smallest units go to the largest remainders (earlier lines win ties).
     *
     * @param  list<string>  $weights
     * @return list<string>
     */
    public static function allocate(string $amount, array $weights, int $places): array
    {
        $totalWeight = Decimal::sum($weights);
        if (Decimal::compare($totalWeight, '0') <= 0) {
            return array_map(fn (): string => Decimal::of(0), $weights);
        }

        $shares = [];
        $remainders = [];
        foreach ($weights as $index => $weight) {
            $exact = Decimal::div(Decimal::mul($amount, $weight), $totalWeight);
            $shares[$index] = Decimal::truncate($exact, $places);
            $remainders[$index] = Decimal::sub($exact, $shares[$index]);
        }

        $unit = $places === 0 ? Decimal::of(1) : Decimal::of('0.'.str_repeat('0', $places - 1).'1');
        $leftoverUnits = (int) bcdiv(Decimal::sub($amount, Decimal::sum($shares)), $unit, 0);

        $order = array_keys($remainders);
        usort($order, fn (int $a, int $b): int => Decimal::compare($remainders[$b], $remainders[$a]) ?: $a <=> $b);

        foreach (array_slice($order, 0, $leftoverUnits) as $index) {
            $shares[$index] = Decimal::add($shares[$index], $unit);
        }

        return $shares;
    }

    private function discount(DiscountType|string|null $type, string|int|float|null $value, string $base, int $places): string
    {
        $value = Decimal::of($value);

        return match ($type === null ? null : DiscountType::from(self::value($type))) {
            DiscountType::Percent => Decimal::round(Decimal::div(Decimal::mul($base, $value), '100'), $places),
            DiscountType::Fixed => Decimal::round($value, $places),
            null => Decimal::of(0),
        };
    }

    private function tax(string $amount, string $rate, TaxMode $mode, int $places): string
    {
        if (Decimal::compare($rate, '0') === 0) {
            return Decimal::of(0);
        }

        $divisor = $mode === TaxMode::Exclusive ? '100' : Decimal::add('100', $rate);

        return Decimal::round(Decimal::div(Decimal::mul($amount, $rate), $divisor), $places);
    }

    private static function value(\BackedEnum|string $value): string
    {
        return $value instanceof \BackedEnum ? (string) $value->value : $value;
    }
}
