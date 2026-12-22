<?php

namespace Tests\Feature\Services\Pdf;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use App\Services\Pdf\ChromePdfRenderer;
use App\Services\Pdf\InvoicePdf;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\Group;
use Smalot\PdfParser\Document;
use Smalot\PdfParser\Parser;
use Symfony\Component\Process\ExecutableFinder;
use Tests\TestCase;

/**
 * Real PDFs from headless Chrome/Edge. Skipped where no browser or Node is installed.
 */
#[Group('pdf')]
class InvoicePdfRenderingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        if (ChromePdfRenderer::browserPath() === null || (new ExecutableFinder)->find((string) config('invoices.pdf.node_binary')) === null) {
            $this->markTestSkipped('Needs Node and Chrome or Edge to render PDFs.');
        }
    }

    public function test_a_short_invoice_prints_on_one_page_with_its_content(): void
    {
        $invoice = $this->invoice(2);

        $pdf = $this->parse(app(InvoicePdf::class)->render($invoice));
        $text = $this->text($pdf);

        $this->assertCount(1, $pdf->getPages());
        foreach (['INV-2026-0042', 'Ada Lovelace', 'Acme Corporation', 'Service line 1', 'Service line 2', '$2,500.00', 'Page 1 of 1'] as $expected) {
            $this->assertStringContainsString($expected, $text);
        }
    }

    public function test_a_long_invoice_flows_onto_more_pages_without_losing_rows(): void
    {
        $invoice = $this->invoice(70);

        $pdf = $this->parse(app(InvoicePdf::class)->render($invoice));
        $text = $this->text($pdf);
        $pages = count($pdf->getPages());

        $this->assertGreaterThanOrEqual(2, $pages);
        for ($n = 1; $n <= 70; $n++) {
            $this->assertSame(1, preg_match_all("/Service line {$n}\b/", $text), "Line {$n} should appear exactly once.");
        }
        $this->assertStringContainsString("Page {$pages} of {$pages}", $text);
        // The table header repeats on every page that continues the table.
        $this->assertGreaterThanOrEqual($pages, substr_count($text, 'Unit price'));
    }

    public function test_uses_the_page_size_and_orientation_from_the_layout(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $layout['page'] = [...$layout['page'], 'size' => 'Letter', 'orientation' => 'landscape'];
        $invoice = $this->invoice(1, ['layout_config' => $layout]);

        $pdf = $this->parse(app(InvoicePdf::class)->render($invoice));
        $box = $pdf->getPages()[0]->getDetails()['MediaBox'];

        // 11 × 8.5 inches in points (Chromium rounds to whole CSS pixels).
        $this->assertEqualsWithDelta(792, $box[2] - $box[0], 2);
        $this->assertEqualsWithDelta(612, $box[3] - $box[1], 2);
    }

    public function test_the_renderer_passes_path_and_temp_explicitly_so_it_works_under_a_web_server(): void
    {
        $environment = ChromePdfRenderer::environment('/tmp/job');

        $this->assertSame('/tmp/job', $environment['TEMP']);
        $this->assertSame('/tmp/job', $environment['TMPDIR']);
        $this->assertNotEmpty($environment['PATH'] ?? null, 'PATH must reach Node, or it cannot start the browser.');
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function invoice(int $items, array $attributes = []): Invoice
    {
        $invoice = Invoice::factory()->for(User::factory())->create([
            'invoice_number' => 'INV-2026-0042',
            'recipient_details' => ['name' => 'Ada Lovelace', 'company' => 'Acme Corporation'],
            'layout_config' => LayoutSpec::defaultLayout(),
            'grand_total' => '2500.00',
            ...$attributes,
        ]);
        for ($n = 1; $n <= $items; $n++) {
            InvoiceItem::factory()->for($invoice)->create(['position' => $n, 'description' => "Service line {$n}", 'quantity' => 1, 'unit_price' => '1250', 'line_total' => '1250']);
        }

        return $invoice;
    }

    private function parse(string $bytes): Document
    {
        $this->assertStringStartsWith('%PDF-', $bytes);

        return (new Parser)->parseContent($bytes);
    }

    private function text(Document $pdf): string
    {
        return (string) preg_replace('/[ \t]+/', ' ', $pdf->getText());
    }
}
