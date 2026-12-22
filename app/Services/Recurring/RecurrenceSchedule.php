<?php

namespace App\Services\Recurring;

use App\Enums\RecurrenceFrequency;
use App\Models\RecurringInvoiceRule;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * When a recurring invoice is due. Occurrences are counted from the start date in the rule's own time zone, at
 * its time of day, so 9:00 stays 9:00 local time across daylight-saving changes. Rules:
 *
 *  - day and week steps add whole days or weeks to the start date (weekly keeps the start date's weekday);
 *  - month and year steps keep the day of the month (the start date's, or the one chosen); when a month is too
 *    short for it, the last day of that month is used, and the next month goes back to the chosen day;
 *  - a local time that does not exist on a daylight-saving change (the skipped hour) moves forward by that hour;
 *  - no occurrence falls after the end date, and with a count there are at most that many occurrences.
 */
final class RecurrenceSchedule
{
    private const MAX_SCAN = 200_000;

    public function __construct(
        private readonly RecurrenceFrequency $frequency,
        private readonly int $interval,
        private readonly ?string $unit,
        private readonly string $timezone,
        private readonly CarbonImmutable $startDate,
        private readonly ?CarbonImmutable $endDate,
        private readonly string $time,
        private readonly ?int $dayOfMonth,
        private readonly ?int $maxCount,
    ) {}

    public static function forRule(RecurringInvoiceRule $rule): self
    {
        return self::fromArray([
            'recurrence_type' => $rule->recurrence_type->value,
            'recurrence_interval' => $rule->recurrence_interval,
            'unit' => $rule->schedule_config['unit'] ?? null,
            'timezone' => $rule->timezone,
            'start_at' => $rule->start_at->toDateString(),
            'end_at' => $rule->end_at?->toDateString(),
            'time' => $rule->schedule_config['time'] ?? '09:00',
            'day_of_month' => $rule->schedule_config['day_of_month'] ?? null,
            'end_after_count' => $rule->end_after_count,
        ]);
    }

    /**
     * @param  array{recurrence_type: string, recurrence_interval?: int|null, unit?: string|null, timezone: string, start_at: string, end_at?: string|null, time?: string|null, day_of_month?: int|null, end_after_count?: int|null}  $data
     */
    public static function fromArray(array $data): self
    {
        $timezone = $data['timezone'];

        return new self(
            RecurrenceFrequency::from($data['recurrence_type']),
            max(1, (int) ($data['recurrence_interval'] ?? 1)),
            $data['unit'] ?? null,
            $timezone,
            CarbonImmutable::parse($data['start_at'], $timezone)->startOfDay(),
            isset($data['end_at']) ? CarbonImmutable::parse($data['end_at'], $timezone)->startOfDay() : null,
            $data['time'] ?? '09:00',
            isset($data['day_of_month']) ? (int) $data['day_of_month'] : null,
            isset($data['end_after_count']) ? (int) $data['end_after_count'] : null,
        );
    }

    /**
     * The UTC time of occurrence $index (the first is 0), or null after the end date or the last counted one.
     */
    public function occurrence(int $index): ?CarbonImmutable
    {
        if ($index < 0 || ($this->maxCount !== null && $index >= $this->maxCount)) {
            return null;
        }

        [$unit, $step] = $this->frequency->step($this->unit, $this->interval);
        $date = match ($unit) {
            'day' => $this->startDate->addDays($index * $step),
            'week' => $this->startDate->addWeeks($index * $step),
            'year' => $this->monthly($index * $step * 12),
            default => $this->monthly($index * $step),
        };
        if ($this->endDate !== null && $date->greaterThan($this->endDate)) {
            return null;
        }

        [$hour, $minute] = array_map('intval', explode(':', $this->time) + [1 => 0]);

        return CarbonImmutable::create($date->year, $date->month, $date->day, $hour, $minute, 0, $this->timezone)->utc();
    }

    /**
     * The first occurrence strictly after the given moment, or null when the schedule has ended.
     */
    public function nextAfter(CarbonInterface $after): ?CarbonImmutable
    {
        for ($index = 0; $index < self::MAX_SCAN; $index++) {
            $at = $this->occurrence($index);
            if ($at === null) {
                return null;
            }
            if ($at->greaterThan($after)) {
                return $at;
            }
        }

        return null;
    }

    /**
     * The next occurrences after the given moment.
     *
     * @return list<CarbonImmutable>
     */
    public function upcoming(CarbonInterface $after, int $count): array
    {
        $times = [];
        $cursor = $after;
        while (count($times) < $count && ($next = $this->nextAfter($cursor)) !== null) {
            $times[] = $next;
            $cursor = $next;
        }

        return $times;
    }

    /**
     * The local date (in the rule's time zone) of an occurrence, which becomes the invoice date.
     */
    public function localDate(CarbonInterface $occurrence): CarbonImmutable
    {
        return CarbonImmutable::instance($occurrence)->setTimezone($this->timezone)->startOfDay();
    }

    private function monthly(int $months): CarbonImmutable
    {
        $month = $this->startDate->startOfMonth()->addMonthsNoOverflow($months);
        $day = min($this->dayOfMonth ?? $this->startDate->day, $month->daysInMonth);

        return $month->setDay($day);
    }
}
