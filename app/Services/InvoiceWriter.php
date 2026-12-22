<?php

namespace App\Services;

use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Models\AccountSetting;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Automation\SendOnFinalize;
use App\Services\Email\InvoiceEmailService;
use App\Support\Layout\LayoutSpec;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Saves an invoice and its line items in one transaction, recalculating every amount on the server. Totals the
 * client sends are never read.
 */
class InvoiceWriter
{
    /**
     * Invoice attributes taken from validated input; everything else is set here.
     */
    private const CONTENT_FIELDS = [
        'status', 'name', 'title', 'invoice_date', 'due_date', 'currency', 'decimal_places', 'formatting', 'tax_mode',
        'invoice_discount_type', 'invoice_discount_value', 'discount_applies', 'extra_charges', 'sender_details',
        'recipient_details', 'reference_number', 'purchase_order_number', 'payment_terms', 'introduction', 'notes',
        'terms', 'payment_instructions', 'footer_text', 'hidden_fields', 'layout_config', 'template_id', 'contact_id',
    ];

    /**
     * Times a save is retried when the database reports a deadlock or serialization failure.
     */
    private const ATTEMPTS = 3;

    private const ITEM_FIELDS = ['item_code', 'description', 'quantity', 'unit', 'unit_price', 'discount_type', 'discount_value', 'tax_rate'];

    public function __construct(
        private InvoiceCalculator $calculator,
        private InvoiceNumberService $numbers,
        private InvoiceActivity $activity,
        private InvoiceEmailService $emails,
    ) {}

    /**
     * Create an invoice. Without an invoice_number one is allocated; with one it is kept as a manual number.
     * $attributes are system-set values (e.g. duplicated_from_id) that never come from request input.
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $attributes
     */
    public function create(User $user, array $data, array $attributes = []): Invoice
    {
        $manual = filled($data['invoice_number'] ?? null);
        $invoiceDate = Carbon::parse($data['invoice_date']);

        if (! $manual) {
            $this->numbers->ensureSequence($user, $invoiceDate);
        }

        return $this->guardNumber(fn (): Invoice => DB::transaction(function () use ($user, $data, $attributes, $manual, $invoiceDate): Invoice {
            $invoice = new Invoice;
            $invoice->user()->associate($user);
            $invoice->fill($this->content($data));
            $invoice->forceFill($attributes);
            $invoice->formatting ??= AccountSetting::forUser($user)->resolvedFormatting();
            $invoice->layout_config ??= LayoutSpec::defaultLayout();

            $invoice->forceFill([
                'invoice_number' => $manual ? trim($data['invoice_number']) : $this->numbers->allocate($user, $invoiceDate),
                'number_is_manual' => $manual,
            ]);

            $saved = $this->persist($invoice, $data['items'] ?? []);
            $this->activity->log($saved, InvoiceActivityType::Created, "Invoice {$saved->invoice_number} created");

            return $saved;
        }, self::ATTEMPTS));
    }

    /**
     * Replace an invoice's content. $data['lock_version'] must match the stored version, or another save got
     * there first and this one is refused with 409.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Invoice $invoice, array $data): Invoice
    {
        return $this->guardNumber(fn (): Invoice => DB::transaction(function () use ($invoice, $data): Invoice {
            $current = Invoice::whereKey($invoice->getKey())->lockForUpdate()->firstOrFail();

            if ($current->lock_version !== (int) $data['lock_version']) {
                throw new ConflictHttpException('This invoice was changed somewhere else. Reload it to see the latest version before saving again.');
            }

            $before = $current->status;
            $content = $this->content($data);
            // A sent or scheduled invoice keeps that status when a stale editor still shows it as draft or finalized.
            $requested = isset($content['status']) ? InvoiceStatus::tryFrom($content['status'] instanceof InvoiceStatus ? $content['status']->value : (string) $content['status']) : null;
            if ($requested !== null && $before->supersedes($requested)) {
                unset($content['status']);
            }
            $current->fill($content);

            $number = trim($data['invoice_number']);
            if ($number !== $current->invoice_number) {
                // A number the user typed is theirs to keep; automatic numbering never overwrites it.
                $current->forceFill(['invoice_number' => $number, 'number_is_manual' => true]);
            }

            $current->lock_version = $current->lock_version + 1;

            $saved = $this->persist($current, $data['items'] ?? []);
            $this->activity->edited($saved);
            if ($saved->status !== $before) {
                $this->activity->log($saved, InvoiceActivityType::StatusChanged, "Status changed from {$before->label()} to {$saved->status->label()}", ['from' => $before->value, 'to' => $saved->status->value]);
                // A canceled invoice is never emailed: stop its emails that have not started sending.
                if ($saved->status === InvoiceStatus::Canceled) {
                    $this->emails->cancelForInvoice($saved);
                }
                if ($before === InvoiceStatus::Draft && $saved->status === InvoiceStatus::Finalized) {
                    $id = $saved->id;
                    DB::afterCommit(fn () => app(SendOnFinalize::class)->handle($id));
                }
            }

            return $saved;
        }, self::ATTEMPTS));
    }

    /**
     * @param  list<array<string, mixed>>  $items
     */
    private function persist(Invoice $invoice, array $items): Invoice
    {
        $result = $this->calculator->calculate(
            array_map(fn (array $item): array => [
                'quantity' => $item['quantity'],
                'unit_price' => $item['unit_price'],
                'discount_type' => $item['discount_type'] ?? null,
                'discount_value' => $item['discount_value'] ?? null,
                'tax_rate' => $item['tax_rate'] ?? null,
            ], $items),
            $invoice->extra_charges ?? [],
            [
                'decimal_places' => $invoice->decimal_places,
                'tax_mode' => $invoice->tax_mode,
                'invoice_discount_type' => $invoice->invoice_discount_type,
                'invoice_discount_value' => $invoice->invoice_discount_value,
                'discount_applies' => $invoice->discount_applies,
            ],
        );

        $invoice->forceFill([
            'client_name' => $this->clientName($invoice->recipient_details ?? []),
            'subtotal' => $result['totals']['subtotal'],
            'discount_total' => $result['totals']['discount_total'],
            'tax_total' => $result['totals']['tax_total'],
            'extra_charges_total' => $result['totals']['extra_charges_total'],
            'grand_total' => $result['totals']['grand_total'],
        ])->save();

        $invoice->items()->delete();
        foreach (array_values($items) as $position => $item) {
            $invoice->items()->make([
                ...Arr::only($item, self::ITEM_FIELDS),
                // Optional amounts arrive as null from the form; the columns store "none" as zero.
                'discount_value' => $item['discount_value'] ?? 0,
                'tax_rate' => $item['tax_rate'] ?? 0,
            ])
                ->forceFill(['position' => $position, ...$result['lines'][$position]])
                ->save();
        }

        return $invoice->load('items');
    }

    /**
     * The invoice attributes taken from validated input, with an empty discount stored as zero.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function content(array $data): array
    {
        $content = Arr::only($data, self::CONTENT_FIELDS);
        if (array_key_exists('invoice_discount_value', $content)) {
            $content['invoice_discount_value'] ??= 0;
        }
        if (array_key_exists('layout_config', $content)) {
            // Sending null resets the design to the default layout.
            $content['layout_config'] ??= LayoutSpec::defaultLayout();
        }

        return $content;
    }

    /**
     * @param  array<string, mixed>  $recipient
     */
    private function clientName(array $recipient): string
    {
        $name = trim((string) ($recipient['company'] ?? '')) ?: trim((string) ($recipient['name'] ?? ''));

        return mb_substr($name, 0, 255);
    }

    /**
     * Turn a lost race for the same number into the same 422 the validator gives.
     *
     * @param  callable(): Invoice  $write
     */
    private function guardNumber(callable $write): Invoice
    {
        try {
            return $write();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages([
                'invoice_number' => 'This invoice number is already used by another invoice.',
            ]);
        }
    }
}
