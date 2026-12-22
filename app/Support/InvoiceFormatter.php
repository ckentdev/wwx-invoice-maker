<?php

namespace App\Support;

use App\Models\AccountSetting;
use IntlDateFormatter;
use NumberFormatter;
use ResourceBundle;

/**
 * Display formatting for invoice amounts and dates, matching web/src/lib/format.ts (both use ICU). Amounts are
 * built from their decimal strings so no digit is lost to floating point; only the currency affixes and
 * separators come from ICU.
 */
class InvoiceFormatter
{
    /** @var array{locale: string, currency_display: string, thousands_separator: ?string, decimal_separator: ?string, date_format: string} */
    private array $formatting;

    /**
     * @param  array<string, mixed>  $formatting
     */
    public function __construct(private string $currency, private int $places, array $formatting)
    {
        $this->formatting = [...AccountSetting::DEFAULT_FORMATTING, ...$formatting];
    }

    public function money(string|int|float|null $amount): string
    {
        $value = Decimal::format(Decimal::of($amount), $this->places);
        $negative = str_starts_with($value, '-');
        [$whole, $fraction] = array_pad(explode('.', ltrim($value, '-')), 2, '');

        $formatter = $this->currencyFormatter();
        $group = $this->formatting['thousands_separator'] === 'none'
            ? ''
            : ($this->formatting['thousands_separator'] ?? $formatter->getSymbol(NumberFormatter::MONETARY_GROUPING_SEPARATOR_SYMBOL));
        $decimal = $this->formatting['decimal_separator'] ?? $formatter->getSymbol(NumberFormatter::MONETARY_SEPARATOR_SYMBOL);

        $number = $this->group($whole, $group, (int) $formatter->getAttribute(NumberFormatter::GROUPING_SIZE), (int) $formatter->getAttribute(NumberFormatter::SECONDARY_GROUPING_SIZE));
        if ($this->places > 0) {
            $number .= $decimal.$fraction;
        }

        // Format the number 7 with no decimals to learn where the symbol and spacing go, then swap in our digits.
        $formatter->setAttribute(NumberFormatter::FRACTION_DIGITS, 0);
        $template = (string) $formatter->formatCurrency(7, $this->currency);
        $formatted = preg_replace('/7/', strtr($number, ['\\' => '\\\\', '$' => '\\$']), $template, 1);

        if ($this->formatting['currency_display'] === 'narrowSymbol') {
            $formatted = str_replace($formatter->getSymbol(NumberFormatter::CURRENCY_SYMBOL), $this->narrowSymbol(), $formatted);
        }

        return ($negative ? '-' : '').$formatted;
    }

    public function date(?string $date): ?string
    {
        if (! $date || ! preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $date, $parts)) {
            return $date ?: null;
        }
        [, $year, $month, $day] = $parts;

        return match ($this->formatting['date_format']) {
            'iso' => "{$year}-{$month}-{$day}",
            'us_numeric' => "{$month}/{$day}/{$year}",
            'eu_numeric' => "{$day}/{$month}/{$year}",
            'dot_numeric' => "{$day}.{$month}.{$year}",
            default => $this->localeDate((int) $year, (int) $month, (int) $day),
        };
    }

    private function currencyFormatter(): NumberFormatter
    {
        $formatter = new NumberFormatter($this->formatting['locale'], NumberFormatter::CURRENCY);
        if ($this->formatting['currency_display'] === 'code') {
            $formatter->setPattern(str_replace('¤', '¤¤', $formatter->getPattern()));
        }
        $formatter->setTextAttribute(NumberFormatter::CURRENCY_CODE, $this->currency);

        return $formatter;
    }

    /**
     * Group digits from the right, e.g. 1,234,567 or (Indian) 12,34,567.
     */
    private function group(string $digits, string $separator, int $size, int $secondary): string
    {
        if ($size <= 0 || strlen($digits) <= $size) {
            return $digits;
        }

        $tail = substr($digits, -$size);
        $head = substr($digits, 0, -$size);
        $step = $secondary > 0 ? $secondary : $size;

        $groups = [];
        while (strlen($head) > $step) {
            array_unshift($groups, substr($head, -$step));
            $head = substr($head, 0, -$step);
        }
        if ($head !== '') {
            array_unshift($groups, $head);
        }

        return implode($separator, [...$groups, $tail]);
    }

    private function narrowSymbol(): string
    {
        foreach ([$this->formatting['locale'], 'root'] as $locale) {
            $bundle = ResourceBundle::create($locale, 'ICUDATA-curr');
            $symbol = $bundle['Currencies%narrow'][$this->currency] ?? null;
            if (is_string($symbol)) {
                return $symbol;
            }
        }

        return (new NumberFormatter($this->formatting['locale'], NumberFormatter::CURRENCY))->getSymbol(NumberFormatter::CURRENCY_SYMBOL);
    }

    private function localeDate(int $year, int $month, int $day): string
    {
        $style = $this->formatting['date_format'] === 'long' ? IntlDateFormatter::LONG : IntlDateFormatter::MEDIUM;
        $formatter = new IntlDateFormatter($this->formatting['locale'], $style, IntlDateFormatter::NONE, 'UTC');

        return (string) $formatter->format(gmmktime(0, 0, 0, $month, $day, $year));
    }
}
