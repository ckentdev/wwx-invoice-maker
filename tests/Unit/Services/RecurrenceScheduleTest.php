<?php

namespace Tests\Unit\Services;

use App\Services\Recurring\RecurrenceSchedule;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

class RecurrenceScheduleTest extends TestCase
{
    /**
     * @param  array<string, mixed>  $overrides
     * @return list<string>
     */
    private function times(array $overrides, int $count = 5, string $after = '2026-01-01 00:00:00'): array
    {
        $schedule = RecurrenceSchedule::fromArray([
            'recurrence_type' => 'monthly',
            'timezone' => 'UTC',
            'start_at' => '2026-01-31',
            'time' => '09:00',
            ...$overrides,
        ]);

        return array_map(fn (CarbonImmutable $at): string => $at->format('Y-m-d H:i'), $schedule->upcoming(CarbonImmutable::parse($after, 'UTC'), $count));
    }

    public function test_monthly_on_the_31st_uses_the_last_day_of_shorter_months_and_returns_to_the_31st(): void
    {
        $this->assertSame(['2026-01-31 09:00', '2026-02-28 09:00', '2026-03-31 09:00', '2026-04-30 09:00', '2026-05-31 09:00'], $this->times([]));
    }

    public function test_a_chosen_day_of_month_and_quarterly_and_yearly_steps(): void
    {
        $this->assertSame(['2026-01-15 09:00', '2026-04-15 09:00', '2026-07-15 09:00'], $this->times(['recurrence_type' => 'quarterly', 'start_at' => '2026-01-10', 'day_of_month' => 15], 3));
        $this->assertSame(['2028-02-29 09:00', '2029-02-28 09:00', '2030-02-28 09:00', '2031-02-28 09:00', '2032-02-29 09:00'], $this->times(['recurrence_type' => 'yearly', 'start_at' => '2028-02-29']));
        $this->assertSame(['2026-01-31 09:00', '2026-07-31 09:00'], $this->times(['recurrence_type' => 'every_six_months'], 2));
        $this->assertSame(['2026-01-31 09:00', '2026-03-31 09:00'], $this->times(['recurrence_type' => 'every_two_months'], 2));
    }

    public function test_daily_weekly_fortnightly_and_custom_steps(): void
    {
        $this->assertSame(['2026-01-31 09:00', '2026-02-01 09:00', '2026-02-02 09:00'], $this->times(['recurrence_type' => 'daily'], 3));
        // 2026-01-07 is a Wednesday; weekly keeps the weekday.
        $this->assertSame(['2026-01-07 09:00', '2026-01-14 09:00'], $this->times(['recurrence_type' => 'weekly', 'start_at' => '2026-01-07'], 2));
        $this->assertSame(['2026-01-07 09:00', '2026-01-21 09:00'], $this->times(['recurrence_type' => 'every_two_weeks', 'start_at' => '2026-01-07'], 2));
        $this->assertSame(['2026-01-05 09:00', '2026-01-15 09:00', '2026-01-25 09:00'], $this->times(['recurrence_type' => 'custom', 'unit' => 'day', 'recurrence_interval' => 10, 'start_at' => '2026-01-05'], 3));
        $this->assertSame(['2026-01-31 09:00', '2026-05-31 09:00'], $this->times(['recurrence_type' => 'custom', 'unit' => 'month', 'recurrence_interval' => 4], 2));
    }

    public function test_stops_at_the_end_date_or_after_the_number_of_invoices(): void
    {
        $this->assertSame(['2026-01-31 09:00', '2026-02-28 09:00'], $this->times(['end_at' => '2026-03-30']));
        $this->assertSame(['2026-01-31 09:00', '2026-02-28 09:00', '2026-03-31 09:00'], $this->times(['end_after_count' => 3]));
        $this->assertSame(['2026-03-31 09:00'], $this->times(['end_after_count' => 3], 5, '2026-03-01 00:00:00'));
    }

    public function test_keeps_local_time_across_time_zones_and_daylight_saving(): void
    {
        // 09:00 in Manila (UTC+8, no DST) is 01:00 UTC.
        $this->assertSame(['2026-01-31 01:00'], $this->times(['timezone' => 'Asia/Manila'], 1));
        // 09:00 in New York is 14:00 UTC in winter and 13:00 UTC in summer.
        $this->assertSame(['2026-02-28 14:00', '2026-03-31 13:00'], $this->times(['timezone' => 'America/New_York'], 2, '2026-02-01 00:00:00'));
        // 02:30 does not exist on 2026-03-08 in New York; it moves to 03:30 local (07:30 UTC). The next day is back to 02:30 (06:30 UTC).
        $this->assertSame(['2026-03-08 07:30', '2026-03-09 06:30'], $this->times(['recurrence_type' => 'daily', 'timezone' => 'America/New_York', 'start_at' => '2026-03-08', 'time' => '02:30'], 2));
    }

    public function test_the_invoice_date_is_the_local_date_of_the_occurrence(): void
    {
        $schedule = RecurrenceSchedule::fromArray(['recurrence_type' => 'monthly', 'timezone' => 'Asia/Manila', 'start_at' => '2026-03-01', 'time' => '06:00']);
        $first = $schedule->occurrence(0);

        // 06:00 on 1 March in Manila is still 28 February in UTC; the invoice is dated 1 March.
        $this->assertSame('2026-02-28 22:00', $first->format('Y-m-d H:i'));
        $this->assertSame('2026-03-01', $schedule->localDate($first)->toDateString());
    }
}
