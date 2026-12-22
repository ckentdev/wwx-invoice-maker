{{-- An invoice email. Everything shown comes from the sender's message and the saved invoice, escaped here. --}}
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>{{ $summary['Invoice'] ?? 'Invoice' }}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
    <tr>
        <td align="center">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;">
                <tr>
                    <td style="padding:28px 28px 8px;font-size:15px;line-height:1.6;">
                        @foreach ($paragraphs as $paragraph)
                            <p style="margin:0 0 14px;">{!! nl2br(e($paragraph)) !!}</p>
                        @endforeach
                    </td>
                </tr>
                @if ($summary !== [])
                    <tr>
                        <td style="padding:4px 28px 28px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4e4e7;border-radius:6px;font-size:14px;">
                                @foreach ($summary as $label => $value)
                                    <tr>
                                        <td style="padding:9px 14px;color:#71717a;{{ $loop->last ? '' : 'border-bottom:1px solid #f4f4f5;' }}">{{ $label }}</td>
                                        <td align="right" style="padding:9px 14px;font-weight:600;{{ $loop->last ? '' : 'border-bottom:1px solid #f4f4f5;' }}">{{ $value }}</td>
                                    </tr>
                                @endforeach
                            </table>
                        </td>
                    </tr>
                @endif
            </table>
            <p style="margin:14px 0 0;font-size:12px;color:#a1a1aa;">Sent by {{ $senderName }}</p>
        </td>
    </tr>
</table>
</body>
</html>
