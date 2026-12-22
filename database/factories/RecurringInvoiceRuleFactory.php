<?php

namespace Database\Factories;

use App\Enums\RecurrenceFrequency;
use App\Enums\RecurringRuleStatus;
use App\Models\Invoice;
use App\Models\RecurringInvoiceRule;
use App\Models\User;
use App\Services\Recurring\RecurringInvoiceConfig;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<RecurringInvoiceRule>
 */
class RecurringInvoiceRuleFactory extends Factory
{
    /**
     * Define the model's default state: monthly on the 1st at 09:00 UTC, copying a one-line invoice.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'name' => 'Monthly retainer',
            'invoice_config' => fn (array $attributes): array => RecurringInvoiceConfig::fromInvoice(
                Invoice::factory()->for(User::findOrFail($attributes['user_id']))->hasItems(1)->create()
            ),
            'recurrence_type' => RecurrenceFrequency::Monthly,
            'recurrence_interval' => 1,
            'schedule_config' => ['time' => '09:00'],
            'timezone' => 'UTC',
            'start_at' => '2026-11-01',
            'status' => RecurringRuleStatus::Active,
            'auto_send' => false,
        ];
    }
}
