<?php

namespace Tests\Feature\Services\Pdf;

use App\Models\Invoice;
use App\Models\User;
use App\Services\Pdf\InvoiceDocument;
use App\Services\Pdf\InvoicePdf;
use App\Support\Layout\LayoutSpec;
use App\Support\Layout\TemplateLibrary;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceDocumentTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_summary_lists_the_amount_without_tax_each_rate_and_the_amount_due(): void
    {
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '20', 'tax_rate' => '12']]);

        $this->assertSame([
            ['kind' => 'subtotal', 'value' => '$20.00'],
            ['kind' => 'discount', 'value' => '$0.00'],
            ['kind' => 'net', 'value' => '$20.00'],
            ['kind' => 'tax', 'value' => '$2.40', 'rate' => '12', 'taxable' => '$20.00'],
            ['kind' => 'total', 'value' => '$22.40'],
            ['kind' => 'due', 'value' => '$22.40 USD'],
        ], app(InvoiceDocument::class)->build($invoice)['totals']);

        $html = $this->html($invoice);
        foreach (['Subtotal', 'Discount', 'Total excluding tax', 'Tax (12% on $20.00)', 'Amount due', '$22.40 USD'] as $expected) {
            $this->assertStringContainsString($expected, $html);
        }
    }

    public function test_each_rate_gets_its_own_row_and_untaxed_invoices_have_no_tax_rows(): void
    {
        $mixed = $this->invoice([
            ['description' => 'A', 'quantity' => 1, 'unit_price' => '100', 'tax_rate' => '12'],
            ['description' => 'B', 'quantity' => 1, 'unit_price' => '50', 'tax_rate' => '5'],
        ]);
        $kinds = array_column(app(InvoiceDocument::class)->build($mixed)['totals'], 'rate', 'value');
        $this->assertSame(['$2.50' => '5', '$12.00' => '12'], $kinds);

        $untaxed = $this->invoice([['description' => 'A', 'quantity' => 1, 'unit_price' => '100']]);
        $this->assertSame(['subtotal', 'discount', 'net', 'total', 'due'], array_column(app(InvoiceDocument::class)->build($untaxed)['totals'], 'kind'));
    }

    public function test_renamed_labels_replace_the_fixed_wording_in_the_pdf(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $this->props($layout, 'totals', ['labelTax' => 'VAT', 'labelDue' => 'Balance', 'labelNet' => 'Net amount']);
        $this->props($layout, 'line_items', ['labelQuantity' => 'Hours', 'labelUnitPrice' => 'Rate']);
        $this->props($layout, 'reference', ['labelPaymentTerms' => 'Payment terms']);
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '20', 'tax_rate' => '12']], ['layout_config' => $layout, 'payment_terms' => 'Net 30']);

        $html = $this->html($invoice);
        foreach (['VAT (12% on $20.00)', 'Balance', 'Net amount', '>Hours<', '>Rate<', 'Payment terms: '] as $expected) {
            $this->assertStringContainsString($expected, $html);
        }
        foreach (['Amount due', 'Total excluding tax', '>Qty<', '>Unit price<'] as $replaced) {
            $this->assertStringNotContainsString($replaced, $html);
        }
    }

    public function test_table_columns_print_in_the_chosen_order_and_can_merge_price_and_quantity(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $this->props($layout, 'line_items', ['columnOrder' => ['amount', 'code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax']]);
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 3, 'unit_price' => '19.99']], ['layout_config' => $layout]);

        $headings = fn (string $html): array => array_map('trim', $this->headings($html));
        $this->assertSame(['Amount', 'Code', 'Description', 'Qty', 'Unit', 'Unit price', 'Discount', 'Tax'], $headings($this->html($invoice)));

        $this->props($layout, 'line_items', ['mergePriceQuantity' => true, 'labelPriceQuantity' => 'Rate']);
        $invoice->update(['layout_config' => $layout]);
        $html = $this->html($invoice->fresh());
        $this->assertSame(['Amount', 'Code', 'Description', 'Unit', 'Rate', 'Discount', 'Tax'], $headings($html));
        $this->assertStringContainsString('$19.99 x 3', $html);
    }

    public function test_the_total_excl_vat_column_shows_the_line_amount_without_tax_and_is_off_by_default(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $inclusive = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '112', 'tax_rate' => '12']], ['layout_config' => $layout, 'tax_mode' => 'inclusive']);
        $this->assertNotContains('Total excl. VAT', array_map('trim', $this->headings($this->html($inclusive))));

        $this->props($layout, 'line_items', ['showTotalExcl' => true]);
        $inclusive->update(['layout_config' => $layout]);
        $html = $this->html($inclusive->fresh());
        $this->assertSame('Total excl. VAT', trim(array_slice($this->headings($html), -1)[0]));
        // 112.00 including 12% tax is 100.00 without it; the amount column keeps the line's own total.
        $this->assertSame(['$112.00', '$100.00'], array_slice($this->cells($html), -2));

        $exclusive = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '100', 'tax_rate' => '12']], ['layout_config' => $layout]);
        $this->assertSame(['$100.00', '$100.00'], array_slice($this->cells($this->html($exclusive)), -2));

        // Total incl. VAT: tax added for exclusive prices, the line's own total for inclusive ones.
        $this->props($layout, 'line_items', ['showTotalIncl' => true, 'labelTotalIncl' => 'With VAT']);
        $exclusive->update(['layout_config' => $layout]);
        $inclusive->update(['layout_config' => $layout]);
        $html = $this->html($exclusive->fresh());
        $this->assertSame('With VAT', trim(array_slice($this->headings($html), -1)[0]));
        $this->assertSame(['$100.00', '$100.00', '$112.00'], array_slice($this->cells($html), -3));
        $this->assertSame(['$112.00', '$100.00', '$112.00'], array_slice($this->cells($this->html($inclusive->fresh())), -3));
    }

    public function test_any_table_column_can_be_hidden_but_one_always_remains(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $this->props($layout, 'line_items', ['hiddenColumns' => ['amount', 'quantity', 'unit_price']]);
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '10']], ['layout_config' => $layout]);
        $this->assertSame(['Code', 'Description', 'Unit', 'Discount', 'Tax'], array_map('trim', $this->headings($this->html($invoice))));

        $this->props($layout, 'line_items', ['hiddenColumns' => ['code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax', 'amount']]);
        $invoice->update(['layout_config' => $layout]);
        $this->assertSame(['Description'], array_map('trim', $this->headings($this->html($invoice->fresh()))));
    }

    public function test_hidden_optional_columns_leave_the_table_even_when_arranged(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $this->props($layout, 'line_items', ['columnOrder' => ['tax', 'amount', 'code', 'description', 'quantity', 'unit', 'unit_price', 'discount']]);
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '10']], ['layout_config' => $layout, 'hidden_fields' => ['items.tax', 'items.item_code']]);

        $this->assertSame(['Amount', 'Description', 'Qty', 'Unit', 'Unit price', 'Discount'], array_map('trim', $this->headings($this->html($invoice))));
    }

    public function test_the_receipt_template_prints_billing_details_below_the_item_with_its_own_wording(): void
    {
        $layout = (new TemplateLibrary)->layout('receipt');
        $this->assertNotNull($layout);
        $invoice = $this->invoice([['description' => 'Claude Pro - Monthly', 'quantity' => 1, 'unit_price' => '1290', 'tax_rate' => '12']], [
            'layout_config' => $layout,
            'tax_mode' => 'inclusive',
            'recipient_details' => ['name' => 'Kent Russell', 'address' => 'Kauswagan MSR
9000 Cagayan de Oro'],
        ]);

        $html = $this->html($invoice);
        $this->assertSame(['Item', 'Price'], array_map('trim', $this->headings($html)));
        foreach (['Subtotal', 'Billing and Payment', 'Kent Russell', 'Kauswagan MSR', '9000 Cagayan de Oro', 'VAT charged at (12% on $1,151.79)', '$138.21'] as $expected) {
            $this->assertStringContainsString($expected, $html);
        }
        $this->assertStringNotContainsString('Amount due', $html);
        // Billing details come after the item table, not before it.
        $this->assertGreaterThan(strpos($html, 'Claude Pro - Monthly'), strpos($html, 'Kent Russell'));
    }

    public function test_hidden_summary_rows_are_left_out(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $this->props($layout, 'totals', ['showNet' => false, 'showDue' => false]);
        $invoice = $this->invoice([['description' => 'Design', 'quantity' => 1, 'unit_price' => '20', 'tax_rate' => '12']], ['layout_config' => $layout]);

        $html = $this->html($invoice);
        $this->assertStringNotContainsString('Total excluding tax', $html);
        $this->assertStringNotContainsString('Amount due', $html);
        $this->assertStringContainsString('Tax (12% on $20.00)', $html);
    }

    /**
     * @param  list<array<string, mixed>>  $items
     * @param  array<string, mixed>  $attributes
     */
    private function invoice(array $items, array $attributes = []): Invoice
    {
        Sanctum::actingAs(User::factory()->create());
        $id = $this->postJson('/api/v1/invoices', [
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace'],
            'items' => $items,
            ...$attributes,
        ])->assertCreated()->json('data.id');

        return Invoice::findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $layout
     * @param  array<string, mixed>  $props
     */
    private function props(array &$layout, string $type, array $props): void
    {
        foreach (['header' => 'elements', 'body' => 'blocks', 'footer' => 'elements'] as $region => $list) {
            foreach ($layout[$region][$list] as $index => $element) {
                if ($element['type'] === $type) {
                    $layout[$region][$list][$index]['props'] = [...$element['props'], ...$props];
                }
            }
        }
    }

    /**
     * @return list<string>
     */
    private function headings(string $html): array
    {
        preg_match_all('#<th\s[^>]*>(.*?)</th>#s', $html, $matches);

        return $matches[1];
    }

    /**
     * @return list<string>
     */
    private function cells(string $html): array
    {
        preg_match('#<table class="items">.*?</table>#s', $html, $table);
        preg_match_all('#<td\s[^>]*>(.*?)</td>#s', $table[0] ?? '', $matches);

        return array_map('trim', $matches[1]);
    }

    private function html(Invoice $invoice): string
    {
        return html_entity_decode(app(InvoicePdf::class)->html($invoice)['html']);
    }
}
