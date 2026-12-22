<?php

namespace App\Services\Pdf;

use App\Contracts\PdfRenderer;
use App\Models\Invoice;
use App\Support\Layout\LayoutSpec;
use Illuminate\Support\Str;

/**
 * Turns a saved invoice into PDF bytes: the stored data and layout are rendered to HTML (resources/views/pdf) and
 * printed by the configured renderer. Always rendered fresh, so an export reflects the latest save.
 */
class InvoicePdf
{
    public function __construct(
        private InvoiceDocument $document,
        private FontEmbedder $fonts,
        private PdfRenderer $renderer,
    ) {}

    public function render(Invoice $invoice): string
    {
        ['html' => $html, 'footer' => $footer, 'page' => $page] = $this->html($invoice);

        return $this->renderer->render($html, $footer, $page);
    }

    /**
     * The HTML pieces and page geometry handed to the renderer.
     *
     * @return array{html: string, footer: string, page: array{width: float, height: float, margin: array{top: float, right: float, bottom: float, left: float}}}
     */
    public function html(Invoice $invoice): array
    {
        $doc = $this->document->build($invoice);
        $layout = $doc['layout'];
        [$width, $height] = LayoutSpec::pageDimensions($layout['page']['size'], $layout['page']['orientation']);
        $margins = $layout['page']['margins'];
        $page = [
            'width' => $width,
            'height' => $height,
            'margin' => [
                'top' => (float) $margins['top'],
                'right' => (float) $margins['right'],
                // The footer band lives in the bottom margin so the renderer can repeat it on every page.
                'bottom' => (float) $margins['bottom'] + $layout['footer']['height'],
                'left' => (float) $margins['left'],
            ],
        ];
        $fontCss = $this->fonts->css($layout);

        return [
            'html' => view('pdf.invoice', ['doc' => $doc, 'page' => $page, 'fontCss' => $fontCss])->render(),
            'footer' => view('pdf.footer', ['doc' => $doc, 'page' => $page, 'fontCss' => $fontCss])->render(),
            'page' => $page,
        ];
    }

    /**
     * A safe download name such as "INV-2026-0001.pdf".
     */
    public static function filename(Invoice $invoice): string
    {
        $name = Str::of($invoice->invoice_number)->ascii()->replaceMatches('/[^A-Za-z0-9._-]+/', '-')->trim('-.')->limit(80, '')->toString();

        return ($name !== '' ? $name : 'invoice').'.pdf';
    }
}
