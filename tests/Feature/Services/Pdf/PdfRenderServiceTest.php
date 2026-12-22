<?php

namespace Tests\Feature\Services\Pdf;

use App\Exceptions\PdfRenderingException;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use App\Services\Pdf\ChromePdfRenderer;
use App\Services\Pdf\InvoicePdf;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/**
 * PDF_SERVICE=true: web requests hand their job to resources/pdf/server.mjs over a Unix socket instead of starting
 * Node themselves.
 */
class PdfRenderServiceTest extends TestCase
{
    use RefreshDatabase;

    private string $socket;

    private ?Process $service = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->socket = sys_get_temp_dir().'/pdf-service-test-'.Str::random(8).'.sock';
        config(['invoices.pdf.service' => true, 'invoices.pdf.service_socket' => $this->socket]);
    }

    protected function tearDown(): void
    {
        $this->service?->stop();
        @unlink($this->socket);

        parent::tearDown();
    }

    public function test_a_stopped_service_fails_with_the_usual_pdf_error(): void
    {
        config(['invoices.pdf.browser_path' => PHP_BINARY]);

        $this->expectException(PdfRenderingException::class);
        $this->expectExceptionMessage('The PDF render service is not running.');

        app(ChromePdfRenderer::class)->render('<p>Hi</p>', '<span></span>', ['width' => 210, 'height' => 297, 'margin' => ['top' => 10, 'right' => 10, 'bottom' => 10, 'left' => 10]]);
    }

    #[Group('pdf')]
    public function test_the_service_renders_the_invoice_pdf(): void
    {
        $this->startService();
        $invoice = Invoice::factory()->for(User::factory())->create(['invoice_number' => 'INV-2026-0042', 'layout_config' => LayoutSpec::defaultLayout()]);
        InvoiceItem::factory()->for($invoice)->create(['position' => 1, 'description' => 'Service line 1']);

        $pdf = app(InvoicePdf::class)->render($invoice);

        $this->assertStringStartsWith('%PDF-', $pdf);
        $this->assertSame([], glob(storage_path('app/pdf-jobs/*')), 'The job folder should be removed after rendering.');
    }

    #[Group('pdf')]
    public function test_the_service_refuses_job_files_outside_the_jobs_folder(): void
    {
        $this->startService();

        $connection = stream_socket_client("unix://{$this->socket}", $errorCode, $errorMessage, 5);
        fwrite($connection, json_encode(['job' => base_path('.env')])."\n");
        $reply = json_decode((string) fgets($connection), true);
        fclose($connection);

        $this->assertSame(['ok' => false, 'error' => 'Rejected job path.'], $reply);
    }

    private function startService(): void
    {
        $node = (string) config('invoices.pdf.node_binary');
        if (ChromePdfRenderer::browserPath() === null || (! is_executable($node) && (new ExecutableFinder)->find($node) === null)) {
            $this->markTestSkipped('Needs Node and Chrome or Edge to render PDFs.');
        }

        $this->service = new Process([$node, resource_path('pdf/server.mjs'), $this->socket, storage_path('app/pdf-jobs')], base_path(), ChromePdfRenderer::environment(sys_get_temp_dir()));
        $this->service->start();
        $this->service->waitUntil(fn (string $type, string $output): bool => str_contains($output, 'listening'));
    }
}
