<?php

namespace Tests\Feature\Api\V1;

use App\Contracts\PdfRenderer;
use App\Exceptions\PdfRenderingException;
use App\Models\Asset;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FakePdfRenderer;
use Tests\TestCase;

class InvoicePdfControllerTest extends TestCase
{
    use RefreshDatabase;

    private FakePdfRenderer $renderer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->renderer = new FakePdfRenderer;
        $this->app->instance(PdfRenderer::class, $this->renderer);
    }

    public function test_returns_401_without_a_token(): void
    {
        $invoice = Invoice::factory()->create();

        $this->getJson("/api/v1/invoices/{$invoice->id}/pdf")->assertUnauthorized();
        $this->postJson("/api/v1/invoices/{$invoice->id}/pdf")->assertUnauthorized();
    }

    public function test_returns_404_for_another_users_invoice_and_renders_nothing(): void
    {
        $invoice = Invoice::factory()->create();
        Sanctum::actingAs(User::factory()->create());

        $this->getJson("/api/v1/invoices/{$invoice->id}/pdf")->assertNotFound();
        $this->postJson("/api/v1/invoices/{$invoice->id}/pdf")->assertNotFound();
        $this->assertSame(0, $this->renderer->calls);
    }

    public function test_streams_the_pdf_inline_with_a_safe_filename(): void
    {
        $invoice = $this->invoiceFor($this->signIn(), ['invoice_number' => 'INV/2026 "0001"']);

        $response = $this->get("/api/v1/invoices/{$invoice->id}/pdf");
        $response->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('Content-Length', (string) strlen($response->getContent()))
            ->assertHeader('Content-Disposition', 'inline; filename="INV-2026-0001.pdf"')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    public function test_download_flag_sends_it_as_an_attachment(): void
    {
        $invoice = $this->invoiceFor($this->signIn(), ['invoice_number' => 'INV-7']);

        $this->get("/api/v1/invoices/{$invoice->id}/pdf?download=1")->assertHeader('Content-Disposition', 'attachment; filename="INV-7.pdf"');
    }

    public function test_renders_the_saved_data_with_user_text_escaped(): void
    {
        $invoice = $this->invoiceFor($this->signIn(), [
            'invoice_number' => 'INV-2026-0042',
            'recipient_details' => ['name' => '<script>alert("x")</script>', 'company' => 'Acme & Sons'],
            'notes' => "Line one\nLine <b>two</b>",
        ]);
        InvoiceItem::factory()->for($invoice)->create(['description' => 'Logo design', 'line_total' => '1500.00']);
        $invoice->forceFill(['grand_total' => '1500.00'])->save();

        $this->get("/api/v1/invoices/{$invoice->id}/pdf")->assertOk();

        $html = $this->renderer->html;
        $this->assertStringContainsString('INV-2026-0042', $html);
        $this->assertStringContainsString('Logo design', $html);
        $this->assertStringContainsString('$1,500.00', $html);
        $this->assertStringContainsString('&lt;script&gt;', $html);
        $this->assertStringNotContainsString('<script>alert', $html);
        $this->assertStringContainsString('Acme &amp; Sons', $html);
        $this->assertStringContainsString('Line &lt;b&gt;two&lt;/b&gt;', $html);
        $this->assertStringContainsString('<span class="pageNumber"></span>', $this->renderer->footer);
    }

    public function test_embeds_only_the_fonts_the_layout_uses_and_the_logo_as_data(): void
    {
        Storage::fake('local');
        $user = $this->signIn();
        Storage::disk('local')->put('assets/logo.png', 'png-bytes');
        $logo = Asset::factory()->for($user)->create(['path' => 'assets/logo.png', 'mime_type' => 'image/png']);
        $layout = LayoutSpec::defaultLayout();
        $layout['header']['elements'][1]['style']['fontFamily'] = 'Lora';
        $invoice = $this->invoiceFor($user, ['sender_details' => ['name' => 'Studio', 'logo_asset_id' => $logo->id], 'layout_config' => $layout]);

        $this->get("/api/v1/invoices/{$invoice->id}/pdf")->assertOk();

        $html = $this->renderer->html;
        $this->assertStringContainsString("font-family:'Inter'", $html);
        $this->assertStringContainsString("font-family:'Lora'", $html);
        $this->assertStringNotContainsString("font-family:'Merriweather'", $html);
        $this->assertStringContainsString('data:image/png;base64,'.base64_encode('png-bytes'), $html);
        $this->assertDoesNotMatchRegularExpression('#(src|href)=["\']https?://#', $html, 'The document must not reference anything over the network.');
    }

    public function test_page_geometry_follows_the_layout_with_the_footer_in_the_bottom_margin(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $layout['page'] = [...$layout['page'], 'size' => 'Letter', 'orientation' => 'landscape'];
        $invoice = $this->invoiceFor($this->signIn(), ['layout_config' => $layout]);

        $this->get("/api/v1/invoices/{$invoice->id}/pdf")->assertOk();

        $this->assertSame(279.4, $this->renderer->page['width']);
        $this->assertSame(215.9, $this->renderer->page['height']);
        $this->assertEquals($layout['page']['margins']['bottom'] + $layout['footer']['height'], $this->renderer->page['margin']['bottom']);
    }

    public function test_signed_links_open_the_pdf_without_a_token(): void
    {
        $invoice = $this->invoiceFor($this->signIn(), ['invoice_number' => 'INV-9']);

        $links = $this->postJson("/api/v1/invoices/{$invoice->id}/pdf")->assertOk()->json('data');
        $this->app['auth']->forgetGuards();

        $this->get($links['url'])->assertOk()->assertHeader('Content-Disposition', 'inline; filename="INV-9.pdf"');
        $this->get($links['download_url'])->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="INV-9.pdf"');
        $this->assertSame('INV-9.pdf', $links['filename']);
    }

    public function test_a_signed_link_cannot_be_changed_to_another_invoice(): void
    {
        $user = $this->signIn();
        $mine = $this->invoiceFor($user);
        $other = Invoice::factory()->create();

        $url = $this->postJson("/api/v1/invoices/{$mine->id}/pdf")->json('data.url');

        $this->get(str_replace("/invoices/{$mine->id}/", "/invoices/{$other->id}/", $url))->assertForbidden();
        $this->get(str_replace('download=0', 'download=1', $url))->assertForbidden();
        $this->get("/api/v1/invoices/{$mine->id}/pdf/file")->assertForbidden();
    }

    public function test_a_signed_link_expires(): void
    {
        $invoice = $this->invoiceFor($this->signIn());
        $url = URL::temporarySignedRoute('v1.invoices.pdf.file', now()->addMinutes(5), ['invoice' => $invoice->id, 'download' => 0], absolute: false);

        $this->travel(6)->minutes();

        $this->get($url)->assertForbidden();
    }

    public function test_returns_429_after_20_exports_in_a_minute(): void
    {
        $invoice = $this->invoiceFor($this->signIn());

        for ($i = 0; $i < 20; $i++) {
            $this->get("/api/v1/invoices/{$invoice->id}/pdf")->assertOk();
        }

        $this->get("/api/v1/invoices/{$invoice->id}/pdf")->assertTooManyRequests();
    }

    public function test_a_renderer_failure_returns_503_without_internal_details(): void
    {
        $this->app->instance(PdfRenderer::class, new class implements PdfRenderer
        {
            public function render(string $html, string $footerHtml, array $page): string
            {
                throw new PdfRenderingException('Chromium crashed at C:\\secret\\path');
            }
        });
        $invoice = $this->invoiceFor($this->signIn());

        $this->getJson("/api/v1/invoices/{$invoice->id}/pdf")
            ->assertStatus(503)
            ->assertExactJson(['message' => 'The PDF could not be created right now. Please try again in a moment.']);
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function invoiceFor(User $user, array $attributes = []): Invoice
    {
        return Invoice::factory()->for($user)->create(['layout_config' => LayoutSpec::defaultLayout(), ...$attributes]);
    }
}
