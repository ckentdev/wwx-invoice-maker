{{-- Content of one header or footer element; mirrors freeContent() in web/src/features/designer/render.tsx. --}}
@php
    use App\Services\Pdf\InvoiceDocument;
    use App\Services\Pdf\LayoutCss;
    $props = $element['props'];
    $accent = $layout['theme']['accentColor'];
    $label = fn ($show, $text) => $show && filled($text) ? '<span style="opacity:.65">'.e($text).' </span>' : '';
@endphp
@switch($element['type'])
    @case('logo')
        @if ($doc['logo'])
            <img src="{{ $doc['logo'] }}" alt="" style="width:100%;height:100%;object-fit:contain;object-position:{{ $props['align'] ?? 'left' }}">
        @endif
        @break
    @case('business_name')
        {{ $doc['businessName'] }}
        @break
    @case('invoice_title')
        {{ $doc['title'] }}
        @break
    @case('invoice_number')
        {!! $label($props['showLabel'] ?? false, $props['label'] ?? null) !!}{{ $doc['invoiceNumber'] }}
        @break
    @case('invoice_date')
        {!! $label($props['showLabel'] ?? false, $props['label'] ?? null) !!}{{ $doc['invoiceDate'] }}
        @break
    @case('due_date')
        @if ($doc['dueDate'])
            {!! $label($props['showLabel'] ?? false, $props['label'] ?? null) !!}{{ $doc['dueDate'] }}
        @endif
        @break
    @case('sender')
    @case('recipient')
        @if (count($doc[$element['type'] === 'sender' ? 'senderLines' : 'recipientLines']))
            <div style="white-space:pre-line">@if (($props['showLabel'] ?? false) && filled($props['label'] ?? null))<div class="section-label" style="color:{{ $accent }};margin-bottom:.8mm">{{ $props['label'] }}</div>@endif{{ implode("\n", $doc[$element['type'] === 'sender' ? 'senderLines' : 'recipientLines']) }}</div>
        @endif
        @break
    @case('reference')
        @foreach ($doc['reference'] as $row)
            <div><span style="opacity:.65">{{ InvoiceDocument::label('reference', $props, $row['key']) }}: </span>{{ $row['value'] }}</div>
        @endforeach
        @break
    @case('custom_text')
        @if (filled($props['text'] ?? null))
            <div style="white-space:pre-line">{{ $props['text'] }}</div>
        @endif
        @break
    @case('divider')
        <div style="border-top:{{ LayoutCss::number($props['thickness'] ?? 0.5) }}pt solid {{ $element['style']['color'] ?? '#D1D5DB' }};margin-top:.5mm"></div>
        @break
    @case('footer_text')
        {{ $doc['footerText'] }}
        @break
    @case('page_number')
        @if ($layout['page']['pageNumbers'])
            Page <span class="pageNumber"></span>@if (($props['format'] ?? 'page_x_of_y') === 'page_x_of_y') of <span class="totalPages"></span>@endif
        @endif
        @break
@endswitch
