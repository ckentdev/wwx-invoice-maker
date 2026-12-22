<?php

namespace App\Enums;

/**
 * One email of an invoice. "Sent" means the mail server accepted it; "Delivered" is only used when a provider
 * confirms delivery, which plain SMTP never does.
 */
enum EmailDeliveryStatus: string
{
    /** Waiting for its scheduled time (Phase 10). */
    case Pending = 'pending';
    case Queued = 'queued';
    case Sending = 'sending';
    case Sent = 'sent';
    case Delivered = 'delivered';
    case Failed = 'failed';
    case Canceled = 'canceled';

    public function canRetry(): bool
    {
        return $this === self::Failed;
    }

    public function canCancel(): bool
    {
        return $this === self::Pending || $this === self::Queued;
    }
}
