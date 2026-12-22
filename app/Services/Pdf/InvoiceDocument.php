<?php

namespace App\Services\Pdf;

use App\Enums\DiscountType;
use App\Enums\TaxMode;
use App\Models\Asset;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Services\InvoiceCalculator;
use App\Support\Decimal;
use App\Support\InvoiceFormatter;
use App\Support\Layout\LayoutSpec;
use Illuminate\Support\Facades\Storage;

/**
 * Everything the printed invoice shows, formatted for display from the saved invoice — the server-side twin of
 * web/src/features/designer/document-data.ts. Totals come from the stored, server-calculated amounts.
 *
 * Fixed wording (table headings, summary rows, reference labels) is not decided here: rows carry a key, and the
 * template names them with the element's own label or the default in shared/layout-spec.json (see label()).
 */
class InvoiceDocument
{
    public function __construct(private readonly InvoiceCalculator $calculator) {}

    /**
     * @return array<string, mixed>
     */
    public function build(Invoice $invoice): array
    {
        $invoice->loadMissing('items');
        $hidden = array_flip($invoice->hidden_fields ?? []);
        $format = new InvoiceFormatter($invoice->currency, $invoice->decimal_places, $invoice->formatting ?? []);
        $sender = $invoice->sender_details ?? [];
        $recipient = $invoice->recipient_details ?? [];
        $shown = fn (string $field, mixed $value): string => isset($hidden[$field]) ? '' : trim((string) $value);
        $layout = $invoice->layout_config ?? LayoutSpec::defaultLayout();

        $reference = array_values(array_filter([
            ['key' => 'labelReference', 'value' => $shown('reference_number', $invoice->reference_number)],
            ['key' => 'labelPurchaseOrder', 'value' => $shown('purchase_order_number', $invoice->purchase_order_number)],
            ['key' => 'labelPaymentTerms', 'value' => $shown('payment_terms', $invoice->payment_terms)],
        ], fn (array $row): bool => $row['value'] !== ''));

        return [
            'layout' => $layout,
            'invoiceNumber' => $invoice->invoice_number,
            'title' => isset($hidden['title']) ? null : (trim((string) $invoice->title) ?: 'Invoice'),
            'invoiceDate' => $format->date($invoice->invoice_date?->toDateString()),
            'dueDate' => isset($hidden['due_date']) || ! $invoice->due_date ? null : $format->date($invoice->due_date->toDateString()),
            'logo' => isset($hidden['sender.logo']) ? null : $this->logoDataUri($sender['logo_asset_id'] ?? null, $invoice->user_id),
            'businessName' => trim((string) ($sender['name'] ?? '')),
            'senderLines' => self::lines(
                $sender['address'] ?? null,
                $shown('sender.email', $sender['email'] ?? null),
                $shown('sender.phone', $sender['phone'] ?? null),
                $shown('sender.website', $sender['website'] ?? null),
                ($taxId = $shown('sender.tax_id', $sender['tax_id'] ?? null)) !== '' ? "Tax ID: {$taxId}" : null,
            ),
            'recipientLines' => self::lines(
                $recipient['name'] ?? null,
                $shown('recipient.company', $recipient['company'] ?? null),
                $recipient['address'] ?? null,
                $shown('recipient.email', $recipient['email'] ?? null),
                $shown('recipient.phone', $recipient['phone'] ?? null),
                ($recipientTax = $shown('recipient.tax_id', $recipient['tax_id'] ?? null)) !== '' ? "Tax ID: {$recipientTax}" : null,
            ),
            'reference' => $reference,
            'columns' => [
                'code' => ! isset($hidden['items.item_code']),
                'unit' => ! isset($hidden['items.unit']),
                'discount' => ! isset($hidden['items.discount']),
                'tax' => ! isset($hidden['items.tax']),
            ],
            'items' => $invoice->items->map(fn (InvoiceItem $item): array => [
                'code' => trim((string) $item->item_code),
                'description' => trim((string) $item->description),
                'quantity' => self::plain($item->quantity),
                'unit' => trim((string) $item->unit),
                'unitPrice' => $format->money($item->unit_price),
                'priceQuantity' => $format->money($item->unit_price).' x '.self::plain($item->quantity),
                'discount' => match ($item->discount_type) {
                    DiscountType::Percent => Decimal::compare(Decimal::of($item->discount_value), '0') > 0 ? self::plain($item->discount_value).'%' : '',
                    DiscountType::Fixed => Decimal::compare(Decimal::of($item->discount_value), '0') > 0 ? $format->money($item->discount_value) : '',
                    null => '',
                },
                'taxRate' => Decimal::compare(Decimal::of($item->tax_rate), '0') !== 0 ? self::plain($item->tax_rate).'%' : '',
                'amount' => $format->money($item->line_total),
                'totalIncl' => $format->money($invoice->tax_mode === TaxMode::Inclusive ? $item->line_total : Decimal::add(Decimal::of($item->line_total), Decimal::of($item->line_tax))),
                'totalExcl' => $format->money($invoice->tax_mode === TaxMode::Inclusive ? Decimal::sub(Decimal::of($item->line_total), Decimal::of($item->line_tax)) : $item->line_total),
            ])->all(),
            'totals' => $this->totals($invoice, $format),
            'introduction' => $shown('introduction', $invoice->introduction) ?: null,
            'notes' => $shown('notes', $invoice->notes) ?: null,
            'paymentInstructions' => $shown('payment_instructions', $invoice->payment_instructions) ?: null,
            'terms' => $shown('terms', $invoice->terms) ?: null,
            'footerText' => $shown('footer_text', $invoice->footer_text) ?: null,
        ];
    }

    /**
     * The summary rows, in order. Each tax rate gets its own row naming the rate and the amount it applies to.
     *
     * @return list<array{kind: string, value: string, rate?: string, taxable?: string}>
     */
    private function totals(Invoice $invoice, InvoiceFormatter $format): array
    {
        $zero = $format->money(0);
        $rows = [['kind' => 'subtotal', 'value' => $format->money($invoice->subtotal)]];
        // The discount always shows (as 0.00 when there is none); extra charges only when there are some.
        $discount = $format->money($invoice->discount_total);
        $rows[] = ['kind' => 'discount', 'value' => $discount === $zero ? $zero : "−{$discount}"];
        if ($format->money($invoice->extra_charges_total) !== $zero) {
            $rows[] = ['kind' => 'charges', 'value' => $format->money($invoice->extra_charges_total)];
        }

        // The stored totals are authoritative; the per-rate split is recomputed from the saved lines by the same calculator.
        $breakdown = $this->calculator->calculate(
            $invoice->items->map(fn (InvoiceItem $item): array => [
                'quantity' => $item->quantity,
                'unit_price' => $item->unit_price,
                'discount_type' => $item->discount_type,
                'discount_value' => $item->discount_value,
                'tax_rate' => $item->tax_rate,
            ])->all(),
            $invoice->extra_charges ?? [],
            [
                'decimal_places' => $invoice->decimal_places,
                'tax_mode' => $invoice->tax_mode,
                'invoice_discount_type' => $invoice->invoice_discount_type,
                'invoice_discount_value' => $invoice->invoice_discount_value,
                'discount_applies' => $invoice->discount_applies,
            ],
        )['tax_breakdown'];

        $rows[] = ['kind' => 'net', 'value' => $format->money(Decimal::sub(Decimal::of($invoice->grand_total), Decimal::of($invoice->tax_total)))];
        foreach ($breakdown as $tax) {
            $rows[] = ['kind' => 'tax', 'value' => $format->money($tax['tax']), 'rate' => $tax['rate'], 'taxable' => $format->money($tax['taxable'])];
        }

        $total = $format->money($invoice->grand_total);
        $rows[] = ['kind' => 'total', 'value' => $total];
        $rows[] = ['kind' => 'due', 'value' => str_contains($total, $invoice->currency) ? $total : "{$total} {$invoice->currency}"];

        return $rows;
    }

    /**
     * An element's wording for a fixed label: what the user typed in the designer, or the spec's default.
     *
     * @param  array<string, mixed>  $props
     */
    public static function label(string $type, array $props, string $key): string
    {
        $value = trim((string) ($props[$key] ?? ''));

        return $value !== '' ? $value : (string) (LayoutSpec::spec()['types'][$type]['defaults'][$key] ?? '');
    }

    /**
     * The line item table's visible columns in print order: the arrangement the user chose (any column missing from
     * it keeps its default place at the end), minus the columns this invoice hides.
     *
     * @param  array<string, mixed>  $props
     * @param  array<string, bool>  $visible  optional columns (code, unit, discount, tax) => shown
     * @return list<array{id: string, field: string, label: string, width: int|float|null, numeric: bool}>
     */
    public static function tableColumns(array $props, array $visible): array
    {
        $all = [];
        foreach (LayoutSpec::spec()['tableColumns'] as $column) {
            $all[$column['id']] = $column;
        }
        $order = array_values(array_unique([...array_filter((array) ($props['columnOrder'] ?? []), fn ($id): bool => isset($all[$id])), ...array_keys($all)]));

        // Merged: one "price x quantity" column in the price's place, and no separate quantity column.
        $merge = ($props['mergePriceQuantity'] ?? false) === true;
        $merged = LayoutSpec::spec()['mergedPriceQuantity'];
        $order = array_values(array_filter($order, fn (string $id): bool => ! ($merge && $id === $merged['replaces'])));

        $columns = array_values(array_filter(
            array_map(fn (string $id): array => $merge && $id === $merged['id'] ? $merged : $all[$id], $order),
            fn (array $column): bool => ! isset($column['enabledBy']) || ($props[$column['enabledBy']] ?? false) === true,
        ));
        $hidden = (array) ($props['hiddenColumns'] ?? []);
        $shown = array_values(array_filter($columns, fn (array $column): bool => ($visible[$column['id']] ?? true) && ! in_array($column['id'], $hidden, true)));

        // A table with every column hidden would be empty, so the description stays.
        return $shown !== [] ? $shown : [$all['description']];
    }

    /**
     * The name of a summary row, e.g. "VAT (12% on $20.00)" for a tax row.
     *
     * @param  array{kind: string, rate?: string, taxable?: string}  $row
     * @param  array<string, mixed>  $props
     */
    public static function totalsLabel(array $row, array $props): string
    {
        $label = self::label('totals', $props, 'label'.ucfirst($row['kind']));

        return $row['kind'] === 'tax' ? "{$label} ({$row['rate']}% on {$row['taxable']})" : $label;
    }

    /**
     * The owner's logo inlined as a data URI, so the renderer never fetches anything over the network.
     */
    private function logoDataUri(mixed $assetId, int $ownerId): ?string
    {
        $asset = $assetId ? Asset::whereKey($assetId)->where('user_id', $ownerId)->first() : null;
        if (! $asset || ! Storage::disk($asset->disk)->exists($asset->path)) {
            return null;
        }

        return 'data:'.$asset->mime_type.';base64,'.base64_encode((string) Storage::disk($asset->disk)->get($asset->path));
    }

    /**
     * @return list<string>
     */
    private static function lines(?string ...$values): array
    {
        $lines = [];
        foreach ($values as $value) {
            foreach (preg_split('/\r?\n/', (string) $value) ?: [] as $line) {
                if (trim($line) !== '') {
                    $lines[] = trim($line);
                }
            }
        }

        return $lines;
    }

    /**
     * "2.5000" → "2.5"; "3.0000" → "3".
     */
    private static function plain(string|int|float|null $value): string
    {
        $text = (string) ($value ?? '');

        return str_contains($text, '.') ? rtrim(rtrim($text, '0'), '.') : $text;
    }
}
