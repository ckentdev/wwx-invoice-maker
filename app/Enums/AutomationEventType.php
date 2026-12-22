<?php

namespace App\Enums;

/**
 * One entry in the automation history. Each records the outcome of something done without the user present.
 */
enum AutomationEventType: string
{
    case InvoiceGenerated = 'invoice_generated';
    case GenerationFailed = 'generation_failed';
    case GenerationSkipped = 'generation_skipped';
    case ReviewRequested = 'review_requested';
    case ReviewApproved = 'review_approved';
    case ReviewDismissed = 'review_dismissed';
    case EmailScheduled = 'email_scheduled';
    case EmailQueued = 'email_queued';
    case EmailSent = 'email_sent';
    case EmailFailed = 'email_failed';
    case EmailCanceled = 'email_canceled';
    case EmailNotSent = 'email_not_sent';

    public function outcome(): string
    {
        return match ($this) {
            self::InvoiceGenerated, self::EmailSent, self::ReviewApproved => 'success',
            self::GenerationFailed, self::EmailFailed, self::EmailNotSent => 'failure',
            self::ReviewRequested => 'waiting',
            default => 'info',
        };
    }
}
