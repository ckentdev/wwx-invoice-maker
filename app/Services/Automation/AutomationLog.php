<?php

namespace App\Services\Automation;

use App\Enums\AutomationEventType;
use App\Models\AutomationEvent;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\User;
use App\Notifications\AutomationAlert;

/**
 * Records the outcome of every automated step in the automation history, and tells the user when one needs them:
 * an invoice waiting for review, or a failure with a way to recover. The account's settings decide which
 * notifications are sent and whether they are also emailed.
 */
class AutomationLog
{
    /**
     * @param  array<string, mixed>  $metadata
     */
    public function record(
        int $userId,
        AutomationEventType $type,
        string $message,
        ?RecurringInvoiceRule $rule = null,
        ?RecurringInvoiceRun $run = null,
        ?Invoice $invoice = null,
        ?InvoiceEmailDelivery $delivery = null,
        array $metadata = [],
    ): AutomationEvent {
        $event = new AutomationEvent;
        $event->forceFill([
            'user_id' => $userId,
            'type' => $type,
            'outcome' => $type->outcome(),
            'recurring_invoice_rule_id' => $rule?->id ?? $run?->recurring_invoice_rule_id,
            'recurring_invoice_run_id' => $run?->id,
            'invoice_id' => $invoice?->id ?? $delivery?->invoice_id,
            'email_delivery_id' => $delivery?->id,
            'message' => mb_substr($message, 0, 500),
            'metadata' => $metadata ?: null,
        ])->save();

        return $event;
    }

    /**
     * An invoice was made for review and waits for the user to approve its email.
     */
    public function notifyReview(User $user, string $message): void
    {
        $settings = $user->automation();
        if ($settings->notify_review) {
            $user->notify(new AutomationAlert('review', 'An invoice is ready for review', $message, '/automations/sending', $settings->notify_by_email));
        }
    }

    /**
     * Something automated failed; the message says what, and the link leads to where it can be fixed or retried.
     */
    public function notifyFailure(User $user, string $title, string $message, string $url): void
    {
        $settings = $user->automation();
        if ($settings->notify_failures) {
            $user->notify(new AutomationAlert('failure', $title, $message, $url, $settings->notify_by_email));
        }
    }
}
