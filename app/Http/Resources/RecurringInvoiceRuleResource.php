<?php

namespace App\Http\Resources;

use App\Enums\RecurrenceFrequency;
use App\Models\RecurringInvoiceRule;
use App\Services\InvoiceCalculator;
use App\Services\Recurring\RecurrenceSchedule;
use App\Support\InvoiceFormatter;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin RecurringInvoiceRule
 */
class RecurringInvoiceRuleResource extends JsonResource
{
    /** Include the next few run times (the detail view). */
    public bool $withUpcoming = false;

    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $invoice = $this->invoice_config['invoice'] ?? [];
        $schedule = RecurrenceSchedule::forRule($this->resource);

        return [
            'id' => $this->id,
            'name' => $this->name,
            'status' => $this->status,
            'contact' => $this->contact ? ['id' => $this->contact->id, 'display_name' => $this->contact->display_name, 'deleted' => $this->contact->trashed()] : null,
            'template_id' => $this->template_id,
            'source_invoice_id' => $this->source_invoice_id,
            'recurrence_type' => $this->recurrence_type,
            'recurrence_interval' => $this->recurrence_interval,
            'unit' => $this->schedule_config['unit'] ?? null,
            'time' => $this->schedule_config['time'] ?? '09:00',
            'day_of_month' => $this->schedule_config['day_of_month'] ?? null,
            'timezone' => $this->timezone,
            'start_at' => $this->start_at->toDateString(),
            'end_at' => $this->end_at?->toDateString(),
            'end_after_count' => $this->end_after_count,
            'summary' => self::describe($this->resource),
            'next_run_at' => $this->next_run_at,
            'last_run_at' => $this->last_run_at,
            'generated_count' => $this->generated_count,
            'auto_send' => $this->auto_send,
            'requires_approval' => $this->requires_approval,
            'invoice' => [
                'recipient_details' => $invoice['recipient_details'] ?? [],
                'currency' => $invoice['currency'] ?? null,
                'payment_terms' => $invoice['payment_terms'] ?? null,
                'notes' => $invoice['notes'] ?? null,
                'due_days' => $this->invoice_config['due_days'] ?? null,
                'items' => $invoice['items'] ?? [],
                'total' => $this->total($invoice),
            ],
            'latest_run' => $this->whenLoaded('latestRun', fn () => $this->latestRun ? RecurringInvoiceRunResource::make($this->latestRun->loadMissing('invoice', 'emailDelivery'))->resolve($request) : null),
            'upcoming' => $this->when($this->withUpcoming && $this->status->value === 'active', fn () => array_map(fn ($at) => $at->toIso8601String(), $schedule->upcoming(now(), 5))),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }

    /**
     * "Every month on day 15 at 09:00 (Asia/Manila)", for lists.
     */
    public static function describe(RecurringInvoiceRule $rule): string
    {
        $config = $rule->schedule_config;
        [$unit, $step] = $rule->recurrence_type->step($config['unit'] ?? null, $rule->recurrence_interval);
        $every = $step === 1 ? "Every {$unit}" : "Every {$step} {$unit}s";
        $every = match ($rule->recurrence_type) {
            RecurrenceFrequency::Daily => 'Daily',
            RecurrenceFrequency::Weekly => 'Weekly',
            RecurrenceFrequency::Quarterly => 'Quarterly',
            RecurrenceFrequency::Yearly => 'Yearly',
            RecurrenceFrequency::Monthly => 'Monthly',
            default => $every,
        };
        $on = match ($unit) {
            'week' => ' on '.$rule->start_at->englishDayOfWeek.'s',
            'month', 'year' => ' on day '.($config['day_of_month'] ?? $rule->start_at->day),
            default => '',
        };

        return "{$every}{$on} at ".($config['time'] ?? '09:00')." ({$rule->timezone})";
    }

    /**
     * The total each generated invoice will have, worked out with the same calculator the invoices use.
     *
     * @param  array<string, mixed>  $invoice
     */
    private function total(array $invoice): ?string
    {
        if (($invoice['items'] ?? []) === [] || ! isset($invoice['currency'])) {
            return null;
        }
        $result = app(InvoiceCalculator::class)->calculate($invoice['items'], $invoice['extra_charges'] ?? [], [
            'decimal_places' => (int) ($invoice['decimal_places'] ?? 2),
            'tax_mode' => $invoice['tax_mode'] ?? 'exclusive',
            'invoice_discount_type' => $invoice['invoice_discount_type'] ?? null,
            'invoice_discount_value' => $invoice['invoice_discount_value'] ?? null,
            'discount_applies' => $invoice['discount_applies'] ?? 'before_tax',
        ]);

        return (new InvoiceFormatter($invoice['currency'], (int) ($invoice['decimal_places'] ?? 2), $invoice['formatting'] ?? []))->money($result['totals']['grand_total']);
    }
}
