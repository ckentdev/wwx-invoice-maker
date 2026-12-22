<?php

namespace App\Enums;

/**
 * Where an invoice is in its life. Email delivery has its own status (EmailDeliveryStatus), so a failed or
 * retried email never changes or corrupts the invoice; only a successful send moves it to Sent.
 */
enum InvoiceStatus: string
{
    case Draft = 'draft';
    case Finalized = 'finalized';
    /** An email for it is waiting for its scheduled time. Reached and left only through email scheduling. */
    case Scheduled = 'scheduled';
    case Sent = 'sent';
    case Canceled = 'canceled';

    /**
     * The statuses a user may move an invoice to by hand. Sent is reached by emailing the invoice (or marking it
     * sent once it is final); Scheduled only by scheduling an email, and it is left by sending or canceling that
     * email (or canceling the invoice). A canceled invoice can only be reopened as a draft.
     */
    public function canBecome(self $next): bool
    {
        if ($next === $this) {
            return true;
        }

        return match ($this) {
            self::Draft => in_array($next, [self::Finalized, self::Canceled], true),
            self::Finalized => in_array($next, [self::Draft, self::Sent, self::Canceled], true),
            self::Scheduled, self::Sent => $next === self::Canceled,
            self::Canceled => $next === self::Draft,
        };
    }

    public function label(): string
    {
        return ucfirst($this->value);
    }

    /**
     * Statuses an editor may still show after the invoice was emailed or scheduled in the background. A save from
     * such an editor keeps the newer status instead of failing.
     */
    public function supersedes(self $requested): bool
    {
        return in_array($this, [self::Scheduled, self::Sent], true) && in_array($requested, [self::Draft, self::Finalized], true);
    }
}
