<?php

namespace Tests\Feature\Hardening;

use App\Enums\EmailDeliveryStatus;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\InvoiceEmailTemplate;
use App\Models\InvoiceItem;
use App\Models\User;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\Pdf\ChromePdfRenderer;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\SentMessage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Group;
use Smalot\PdfParser\Parser;
use Symfony\Component\Process\ExecutableFinder;
use Tests\Support\StubInvoiceMailers;
use Tests\TestCase;

/**
 * A long invoice emailed with its real PDF (headless Chrome or Edge): the attachment has every page and every line.
 * The email goes through the real job and the in-memory "array" mail transport, so the bytes checked are the ones
 * that would be sent.
 */
#[Group('pdf')]
class MultiPageAttachmentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        if (ChromePdfRenderer::browserPath() === null || (new ExecutableFinder)->find((string) config('invoices.pdf.node_binary')) === null) {
            $this->markTestSkipped('Needs Node and Chrome or Edge to render PDFs.');
        }
    }

    public function test_a_multi_page_invoice_is_attached_whole(): void
    {
        $user = User::factory()->create(['name' => 'Studio North']);
        Sanctum::actingAs($user);
        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers);
        $invoice = Invoice::factory()->for($user)->create([
            'invoice_number' => 'INV-2026-0900',
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'layout_config' => LayoutSpec::defaultLayout(),
        ]);
        for ($n = 1; $n <= 80; $n++) {
            InvoiceItem::factory()->for($invoice)->create(['position' => $n, 'description' => "Service line {$n}", 'quantity' => 1, 'unit_price' => '100', 'line_total' => '100']);
        }

        $this->postJson("/api/v1/invoices/{$invoice->id}/send", [
            'to' => 'ada@acme.test',
            'subject' => InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => InvoiceEmailTemplate::STANDARD_BODY,
            'attach_pdf' => true,
            'idempotency_key' => 'multi-page-attachment',
        ])->assertAccepted();

        $this->assertSame(EmailDeliveryStatus::Sent, InvoiceEmailDelivery::sole()->status);
        /** @var list<SentMessage> $sent */
        $sent = app('mailer')->getSymfonyTransport()->messages()->all();
        $this->assertCount(1, $sent);
        $attachments = $sent[0]->getOriginalMessage()->getAttachments();
        $this->assertCount(1, $attachments);
        $this->assertSame('INV-2026-0900.pdf', $attachments[0]->getFilename());
        $this->assertSame('application/pdf', $attachments[0]->getMediaType().'/'.$attachments[0]->getMediaSubtype());

        $pdf = (new Parser)->parseContent($attachments[0]->getBody());
        $text = (string) preg_replace('/[ \t]+/', ' ', $pdf->getText());
        $pages = count($pdf->getPages());
        $this->assertGreaterThanOrEqual(2, $pages);
        for ($n = 1; $n <= 80; $n++) {
            $this->assertSame(1, preg_match_all("/Service line {$n}\b/", $text), "Line {$n} should be in the attachment exactly once.");
        }
        $this->assertStringContainsString("Page {$pages} of {$pages}", $text);
    }
}
