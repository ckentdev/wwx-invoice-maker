<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\InvoiceActivityType;
use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Services\InvoiceActivity;
use App\Services\Pdf\InvoicePdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\URL;

class InvoicePdfController extends Controller
{
    /**
     * A freshly rendered PDF of the saved invoice, for the signed-in owner. ?download=1 saves it as a file.
     */
    public function show(Request $request, Invoice $invoice, InvoicePdf $pdf): Response
    {
        Gate::authorize('view', $invoice);

        return $this->pdfResponse($invoice, $pdf, $request->boolean('download'));
    }

    /**
     * Short-lived signed links to the PDF, for an iframe preview, the print dialog or a plain download link,
     * none of which can send the API token.
     */
    public function store(Invoice $invoice, InvoiceActivity $activity): JsonResponse
    {
        Gate::authorize('view', $invoice);
        $activity->log($invoice, InvoiceActivityType::PdfGenerated, 'PDF exported');

        $expires = now()->addMinutes(config('invoices.pdf.link_lifetime_minutes'));
        $link = fn (bool $download): string => URL::temporarySignedRoute(
            'v1.invoices.pdf.file',
            $expires,
            ['invoice' => $invoice->id, 'download' => $download ? 1 : 0],
            absolute: false,
        );

        return response()->json(['data' => [
            'url' => $link(false),
            'download_url' => $link(true),
            'filename' => InvoicePdf::filename($invoice),
            'expires_at' => $expires->toIso8601String(),
        ]]);
    }

    /**
     * The PDF behind a signed link. The signature covers the invoice and the download flag.
     */
    public function file(Request $request, Invoice $invoice, InvoicePdf $pdf): Response
    {
        return $this->pdfResponse($invoice, $pdf, $request->boolean('download'));
    }

    private function pdfResponse(Invoice $invoice, InvoicePdf $pdf, bool $download): Response
    {
        $filename = InvoicePdf::filename($invoice);

        $bytes = $pdf->render($invoice);

        return response($bytes, 200, [
            'Content-Type' => 'application/pdf',
            // Without a length, browsers cannot show download progress or tell a finished file from a cut-off one.
            'Content-Length' => (string) strlen($bytes),
            'Content-Disposition' => ($download ? 'attachment' : 'inline').'; filename="'.$filename.'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
