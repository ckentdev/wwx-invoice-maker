{{--
    The footer band, printed by Chromium in the bottom margin of every page. It is a separate document, so it
    carries its own fonts and styles. Chromium fills .pageNumber and .totalPages.
--}}
@php
    use App\Services\Pdf\LayoutCss;
    $layout = $doc['layout'];
    $margins = $layout['page']['margins'];
@endphp
<style>
{!! $fontCss !!}
/* Chromium wraps the template in #footer with 0.4cm bottom padding; remove it so the band sits where the layout puts it. */
html, body, #footer { margin: 0 !important; padding: 0 !important; }
.footer-area { position: relative; width: {{ LayoutCss::number($page['width']) }}mm; height: {{ LayoutCss::number($margins['bottom'] + $layout['footer']['height']) }}mm; {!! LayoutCss::document($layout['theme']) !!} line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.footer-band { position: absolute; left: {{ LayoutCss::number($margins['left']) }}mm; top: 0; width: {{ LayoutCss::number($page['width'] - $margins['left'] - $margins['right']) }}mm; height: {{ LayoutCss::number($layout['footer']['height']) }}mm; }
.el { position: absolute; overflow: hidden; box-sizing: border-box; }
.section-label { font-weight: 600; text-transform: uppercase; letter-spacing: .02em; font-size: .92em; }
</style>
<div class="footer-area"><div class="footer-band">
@foreach ($layout['footer']['elements'] as $element)
    @if ($element['visible'])
        <div class="el" style="{{ LayoutCss::freeElement($element) }}">@include('pdf.free-element', ['element' => $element, 'layout' => $layout, 'doc' => $doc])</div>
    @endif
@endforeach
</div></div>
