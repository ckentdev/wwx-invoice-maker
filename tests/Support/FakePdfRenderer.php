<?php

namespace Tests\Support;

use App\Contracts\PdfRenderer;

/**
 * Records what would be printed instead of starting a browser.
 */
class FakePdfRenderer implements PdfRenderer
{
    public ?string $html = null;

    public ?string $footer = null;

    /** @var array<string, mixed>|null */
    public ?array $page = null;

    public int $calls = 0;

    public function render(string $html, string $footerHtml, array $page): string
    {
        $this->calls++;
        $this->html = $html;
        $this->footer = $footerHtml;
        $this->page = $page;

        return "%PDF-1.7\n% fake invoice\n%%EOF";
    }
}
