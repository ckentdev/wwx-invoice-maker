<?php

namespace App\Services\Pdf;

use Illuminate\Support\Facades\File;

/**
 * @font-face rules for the fonts a layout uses, with the WOFF2 files from public/fonts inlined as data URIs so the
 * renderer needs no network access. Chromium embeds only the glyphs actually printed.
 */
class FontEmbedder
{
    /**
     * @param  array<string, mixed>  $layout
     */
    public function css(array $layout): string
    {
        $families = $this->families($layout);
        $manifest = json_decode((string) File::get(public_path('fonts/fonts.json')), true, flags: JSON_THROW_ON_ERROR);
        $encoded = [];
        $css = '';

        foreach ($manifest as $face) {
            if (! in_array($face['family'], $families, true)) {
                continue;
            }
            $data = $encoded[$face['file']] ??= base64_encode((string) File::get(public_path('fonts/'.$face['file'])));
            $css .= "@font-face{font-family:'{$face['family']}';font-style:normal;font-weight:{$face['weight']};"
                ."src:url(data:font/woff2;base64,{$data}) format('woff2');unicode-range:{$face['unicodeRange']};}\n";
        }

        return $css;
    }

    /**
     * @param  array<string, mixed>  $layout
     * @return list<string>
     */
    public function families(array $layout): array
    {
        $families = [$layout['theme']['fontFamily']];
        foreach ([...$layout['header']['elements'], ...$layout['body']['blocks'], ...$layout['footer']['elements']] as $element) {
            if (! empty($element['style']['fontFamily'])) {
                $families[] = $element['style']['fontFamily'];
            }
        }

        return array_values(array_unique($families));
    }
}
