{{--
    The printed invoice. Mirrors web/src/features/designer (render.tsx and InvoiceDocument.tsx): the header band
    opens the first page, body blocks flow and break between table rows and paragraphs, and the footer band is
    printed on every page by the renderer's footer template (pdf.footer). No scripts; all text is escaped.
--}}
@php
    use App\Services\Pdf\InvoiceDocument;
    use App\Services\Pdf\LayoutCss;
    $layout = $doc['layout'];
    $accent = $layout['theme']['accentColor'];
    $cell = 'padding:1.4mm 1.6mm;vertical-align:top;text-align:left;';
    $num = 'padding:1.4mm 1.6mm;vertical-align:top;text-align:right;white-space:nowrap;';
    $paragraphs = fn (?string $text) => $text === null ? [] : preg_split('/\r?\n/', $text);
    $columns = $doc['columns'];
@endphp
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>{{ $doc['invoiceNumber'] }}</title>
<style>
{!! $fontCss !!}
@page { size: {{ LayoutCss::number($page['width']) }}mm {{ LayoutCss::number($page['height']) }}mm; }
html, body { margin: 0; padding: 0; }
body { {!! LayoutCss::document($layout['theme']) !!} line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.header-band { position: relative; height: {{ LayoutCss::number($layout['header']['height']) }}mm; }
.el { position: absolute; overflow: hidden; box-sizing: border-box; }
.block { margin-bottom: {{ LayoutCss::BLOCK_GAP }}mm; }
.atom, .keep { break-inside: avoid; page-break-inside: avoid; }
.paragraph { white-space: pre-wrap; min-height: 1em; }
.section-label { font-weight: 600; text-transform: uppercase; letter-spacing: .02em; font-size: .92em; }
table.items { width: 100%; border-collapse: collapse; table-layout: fixed; }
table.items thead { display: table-header-group; }
table.items tr { break-inside: avoid; page-break-inside: avoid; }
</style>
</head>
<body>
<div class="header-band">
    @foreach ($layout['header']['elements'] as $element)
        @if ($element['visible'])
            <div class="el" style="{{ LayoutCss::freeElement($element) }}">@include('pdf.free-element', ['element' => $element, 'layout' => $layout, 'doc' => $doc])</div>
        @endif
    @endforeach
</div>

@foreach ($layout['body']['blocks'] as $block)
    @continue(! $block['visible'])
    @php
        $props = $block['props'];
        $blockStyle = LayoutCss::text($block['style']).LayoutCss::box($block['style']);
        $text = match ($block['type']) {
            'introduction' => $doc['introduction'],
            'sender' => $doc['senderLines'] !== [] ? implode("\n", $doc['senderLines']) : null,
            'recipient' => $doc['recipientLines'] !== [] ? implode("\n", $doc['recipientLines']) : null,
            'notes' => $doc['notes'],
            'payment_instructions' => $doc['paymentInstructions'],
            'terms' => $doc['terms'],
            'custom_text' => filled($props['text'] ?? null) ? $props['text'] : null,
            default => null,
        };
    @endphp
    @switch($block['type'])
        @case('introduction')
        @case('sender')
        @case('recipient')
        @case('notes')
        @case('payment_instructions')
        @case('terms')
        @case('custom_text')
            @if ($text !== null)
                <div class="block" style="{{ $blockStyle }}">
                    @foreach ($paragraphs($text) as $index => $line)
                        <div class="atom paragraph">@if ($index === 0 && ($props['showLabel'] ?? false) && filled($props['label'] ?? null))<div class="section-label" style="color:{{ $accent }};margin-bottom:1mm">{{ $props['label'] }}</div>@endif{{ $line === '' ? "\u{00A0}" : $line }}</div>
                    @endforeach
                </div>
            @endif
            @break
        @case('divider')
            <div class="block keep" style="{{ $blockStyle }}"><div style="border-top:{{ LayoutCss::number($props['thickness'] ?? 0.5) }}pt solid {{ $block['style']['color'] ?? '#D1D5DB' }}"></div></div>
            @break
        @case('signature')
            <div class="block keep" style="{{ $blockStyle }}">
                <div style="padding-top:12mm;width:65mm;{{ ($block['style']['align'] ?? 'left') === 'right' ? 'margin-left:auto;' : (($block['style']['align'] ?? 'left') === 'center' ? 'margin-left:auto;margin-right:auto;' : '') }}">
                    <div style="border-top:.3mm solid currentColor;padding-top:1.5mm;font-size:.92em;opacity:.8">{{ $props['label'] ?? '' }}</div>
                </div>
            </div>
            @break
        @case('totals')
            @php
                $align = $block['style']['align'] ?? 'right';
                $toggles = ['subtotal' => 'showSubtotal', 'discount' => 'showDiscount', 'charges' => 'showCharges', 'net' => 'showNet', 'tax' => 'showTax', 'due' => 'showDue'];
                $rows = array_filter($doc['totals'], fn ($row) => ! isset($toggles[$row['kind']]) || ($props[$toggles[$row['kind']]] ?? true) !== false);
            @endphp
            <div class="block keep" style="{{ $blockStyle }}">
                <table style="width:55%;border-collapse:collapse;{{ $align === 'left' ? '' : ($align === 'center' ? 'margin-left:auto;margin-right:auto;' : 'margin-left:auto;') }}">
                    <tbody>
                    @foreach ($rows as $row)
                        @if ($row['kind'] === 'total')
                            <tr style="border-top:.4mm solid {{ $accent }};font-weight:700;font-size:1.15em">
                                <td style="padding:2mm 1.6mm 1mm">{{ InvoiceDocument::totalsLabel($row, $props) }}</td>
                                <td style="padding:2mm 1.6mm 1mm;text-align:right;white-space:nowrap">{{ $row['value'] }}</td>
                            </tr>
                        @elseif ($row['kind'] === 'due')
                            <tr style="font-weight:600">
                                <td style="padding:.8mm 1.6mm">{{ InvoiceDocument::totalsLabel($row, $props) }}</td>
                                <td style="padding:.8mm 1.6mm;text-align:right;white-space:nowrap">{{ $row['value'] }}</td>
                            </tr>
                        @else
                            <tr>
                                <td style="padding:.8mm 1.6mm;opacity:.75">{{ InvoiceDocument::totalsLabel($row, $props) }}</td>
                                <td style="padding:.8mm 1.6mm;text-align:right;white-space:nowrap">{{ $row['value'] }}</td>
                            </tr>
                        @endif
                    @endforeach
                    </tbody>
                </table>
            </div>
            @break
        @case('line_items')
            <div class="block" style="{{ $blockStyle }}">
                @php($tableColumns = InvoiceDocument::tableColumns($props, $columns))
                <table class="items">
                    <colgroup>
                        @foreach ($tableColumns as $column)
                            <col @if ($column['width'] !== null)style="width:{{ $column['width'] }}mm"@endif>
                        @endforeach
                    </colgroup>
                    <thead>
                        <tr style="font-weight:600;{{ isset($props['headerBackground']) ? "background:{$props['headerBackground']};" : '' }}{{ isset($props['headerColor']) ? "color:{$props['headerColor']};" : '' }}">
                            @foreach ($tableColumns as $column)
                                <th style="{{ $column['numeric'] ? $num : $cell }}">{{ InvoiceDocument::label('line_items', $props, $column['label']) }}</th>
                            @endforeach
                        </tr>
                    </thead>
                    <tbody>
                    @foreach ($doc['items'] as $index => $item)
                        <tr style="border-bottom:.2mm solid #E5E7EB;{{ ($props['striped'] ?? false) && $index % 2 === 1 ? 'background:#F9FAFB;' : '' }}">
                            @foreach ($tableColumns as $column)
                                <td style="{{ $column['numeric'] ? $num : $cell }}{{ $column['id'] === 'description' ? 'white-space:pre-wrap;overflow-wrap:anywhere' : '' }}{{ $column['id'] === 'amount' ? 'font-weight:500' : '' }}">{{ $item[$column['field']] }}</td>
                            @endforeach
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
            @break
    @endswitch
@endforeach
</body>
</html>
