<?php

namespace App\Contracts;

use App\Exceptions\PdfRenderingException;

interface PdfRenderer
{
    /**
     * Print a document to PDF bytes.
     *
     * @param  array{width: float, height: float, margin: array{top: float, right: float, bottom: float, left: float}}  $page  millimetres
     *
     * @throws PdfRenderingException
     */
    public function render(string $html, string $footerHtml, array $page): string;
}
