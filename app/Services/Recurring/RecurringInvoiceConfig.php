<?php

namespace App\Services\Recurring;

use App\Enums\InvoiceStatus;
use App\Http\Requests\InvoiceRequest;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\RecurringInvoiceRule;
use App\Models\User;
use BackedEnum;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * The invoice content a recurring invoice copies on every run, stored as a versioned snapshot:
 * ['version' => 1, 'invoice' => [...content and items...], 'due_days' => int|null].
 */
final class RecurringInvoiceConfig
{
    /** Content copied from the source invoice: everything except its number, dates, status and totals. */
    public const FIELDS = [
        'name', 'title', 'currency', 'decimal_places', 'formatting', 'tax_mode', 'invoice_discount_type', 'invoice_discount_value',
        'discount_applies', 'extra_charges', 'sender_details', 'recipient_details', 'reference_number', 'purchase_order_number',
        'payment_terms', 'introduction', 'notes', 'terms', 'payment_instructions', 'footer_text', 'hidden_fields', 'layout_config',
        'template_id', 'contact_id',
    ];

    private const ITEM_FIELDS = ['item_code', 'description', 'quantity', 'unit', 'unit_price', 'discount_type', 'discount_value', 'tax_rate'];

    private function __construct() {}

    /**
     * Snapshot an invoice's content. The due date becomes a number of days after the invoice date.
     *
     * @return array{version: int, invoice: array<string, mixed>, due_days: int|null}
     */
    public static function fromInvoice(Invoice $invoice): array
    {
        $invoice->loadMissing('items');
        $content = [];
        foreach (self::FIELDS as $field) {
            $content[$field] = self::plain($invoice->getAttribute($field));
        }
        $content['items'] = $invoice->items->map(fn (InvoiceItem $item): array => array_map(self::plain(...), $item->only(self::ITEM_FIELDS)))->values()->all();

        return [
            'version' => RecurringInvoiceRule::CONFIG_VERSION,
            'invoice' => $content,
            'due_days' => $invoice->due_date && $invoice->invoice_date ? (int) $invoice->invoice_date->diffInDays($invoice->due_date) : null,
        ];
    }

    /**
     * The new invoice for one run: the snapshot, dated by the run, with the next automatic number.
     *
     * @return array<string, mixed>
     */
    public static function payload(RecurringInvoiceRule $rule, CarbonImmutable $invoiceDate): array
    {
        $config = $rule->invoice_config;
        $dueDays = $config['due_days'] ?? null;

        return [
            ...$config['invoice'],
            'invoice_number' => null,
            'status' => InvoiceStatus::Draft->value,
            'invoice_date' => $invoiceDate->toDateString(),
            'due_date' => $dueDays !== null ? $invoiceDate->addDays((int) $dueDays)->toDateString() : null,
        ];
    }

    /**
     * Check a payload with the same rules as the invoice API, plus what a run needs: a recipient and at least one
     * line. Throws with a message saying what to fix.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed> the validated payload
     */
    public static function validate(array $payload, User $user): array
    {
        $validator = Validator::make($payload, InvoiceRequest::rulesFor($user));
        $validator->after(fn ($validator) => InvoiceRequest::checkContent($validator, $payload));
        $validator->after(function ($validator) use ($payload): void {
            $recipient = $payload['recipient_details'] ?? [];
            if (trim((string) ($recipient['name'] ?? '')) === '' && trim((string) ($recipient['company'] ?? '')) === '') {
                $validator->errors()->add('recipient_details.name', 'Add a client to bill.');
            }
            if (($payload['items'] ?? []) === []) {
                $validator->errors()->add('items', 'Add at least one line item.');
            }
        });

        if ($validator->fails()) {
            throw ValidationException::withMessages($validator->errors()->toArray());
        }

        return $validator->validated();
    }

    private static function plain(mixed $value): mixed
    {
        return $value instanceof BackedEnum ? $value->value : $value;
    }
}
