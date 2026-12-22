<?php

namespace App\Services;

use App\Enums\DuplicateDueDate;
use App\Enums\DuplicateInvoiceDate;
use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Models\AccountSetting;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * Creates an independent copy of an invoice: same parties, lines, text, settings and design, with a new number and
 * dates set by the owner's duplication settings. The original is only read, never written.
 */
class InvoiceDuplicator
{
    public function __construct(private InvoiceWriter $writer, private InvoiceActivity $activity) {}

    /**
     * @param  string|null  $invoiceNumber  a number typed by the user; null allocates the next automatic one
     * @param  string|null  $today  the user's current date (YYYY-MM-DD), so "today" follows their time zone
     */
    public function duplicate(Invoice $source, ?string $invoiceNumber = null, ?string $today = null): Invoice
    {
        $source->loadMissing('items', 'user');
        $settings = AccountSetting::forUser($source->user);
        [$invoiceDate, $dueDate] = $this->dates($source, $settings, Carbon::parse($today ?? now()->toDateString()));

        $copy = $this->writer->create($source->user, [
            'invoice_number' => $invoiceNumber,
            'status' => InvoiceStatus::Draft,
            'title' => $source->title,
            'invoice_date' => $invoiceDate->toDateString(),
            'due_date' => $dueDate?->toDateString(),
            'currency' => $source->currency,
            'decimal_places' => $source->decimal_places,
            'formatting' => $source->formatting,
            'tax_mode' => $source->tax_mode,
            'invoice_discount_type' => $source->invoice_discount_type,
            'invoice_discount_value' => $source->invoice_discount_value,
            'discount_applies' => $source->discount_applies,
            'extra_charges' => $source->extra_charges ?? [],
            'sender_details' => $source->sender_details ?? [],
            'recipient_details' => $source->recipient_details ?? [],
            'name' => $source->name,
            'reference_number' => $source->reference_number,
            'purchase_order_number' => $source->purchase_order_number,
            'payment_terms' => $source->payment_terms,
            'introduction' => $source->introduction,
            'notes' => $source->notes,
            'terms' => $source->terms,
            'payment_instructions' => $source->payment_instructions,
            'footer_text' => $source->footer_text,
            'hidden_fields' => $source->hidden_fields ?? [],
            'layout_config' => $source->layout_config,
            'template_id' => $source->template_id,
            'contact_id' => $source->contact_id,
            'items' => $source->items->map(fn (InvoiceItem $item): array => [
                'item_code' => $item->item_code,
                'description' => $item->description,
                'quantity' => $item->quantity,
                'unit' => $item->unit,
                'unit_price' => $item->unit_price,
                'discount_type' => $item->discount_type,
                'discount_value' => $item->discount_value,
                'tax_rate' => $item->tax_rate,
            ])->all(),
        ], ['duplicated_from_id' => $source->id]);

        $this->activity->log($source, InvoiceActivityType::Duplicated, "Duplicated as {$copy->invoice_number}", ['invoice_id' => $copy->id]);
        $this->activity->log($copy, InvoiceActivityType::Duplicated, "Duplicated from {$source->invoice_number}", ['invoice_id' => $source->id]);

        return $copy;
    }

    /**
     * The copy's invoice date (today or the original's) and due date (recalculated from the payment terms, or the
     * same number of days after the invoice date as the original). No due date stays no due date.
     *
     * @return array{CarbonInterface, ?CarbonInterface}
     */
    private function dates(Invoice $source, AccountSetting $settings, CarbonInterface $today): array
    {
        $invoiceDate = $settings->duplicate_invoice_date === DuplicateInvoiceDate::Original ? $source->invoice_date->copy() : $today->copy();

        if ($source->due_date === null) {
            return [$invoiceDate, null];
        }

        $dueDate = $settings->duplicate_due_date === DuplicateDueDate::Preserve
            ? $invoiceDate->copy()->addDays((int) $source->invoice_date->diffInDays($source->due_date))
            : $invoiceDate->copy()->addDays($settings->payment_terms_days);

        return [$invoiceDate, $dueDate];
    }
}
