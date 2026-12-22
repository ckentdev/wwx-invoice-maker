<?php

namespace App\Enums;

enum RecurrenceFrequency: string
{
    case Daily = 'daily';
    case Weekly = 'weekly';
    case EveryTwoWeeks = 'every_two_weeks';
    case Monthly = 'monthly';
    case EveryTwoMonths = 'every_two_months';
    case Quarterly = 'quarterly';
    case EverySixMonths = 'every_six_months';
    case Yearly = 'yearly';
    /** Every N days, weeks, months or years. */
    case Custom = 'custom';

    /**
     * The calendar unit and how many of it lie between invoices. Custom takes both from the rule.
     *
     * @return array{0: string, 1: int}
     */
    public function step(?string $customUnit = null, int $customInterval = 1): array
    {
        return match ($this) {
            self::Daily => ['day', 1],
            self::Weekly => ['week', 1],
            self::EveryTwoWeeks => ['week', 2],
            self::Monthly => ['month', 1],
            self::EveryTwoMonths => ['month', 2],
            self::Quarterly => ['month', 3],
            self::EverySixMonths => ['month', 6],
            self::Yearly => ['year', 1],
            self::Custom => [$customUnit ?? 'month', max(1, $customInterval)],
        };
    }
}
