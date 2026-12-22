<?php

namespace App\Services\Automation;

use App\Enums\AutomationEventType;
use App\Enums\EmailSource;
use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Services\Email\InvoiceEmailService;
use Illuminate\Validation\ValidationException;

/**
 * "Email invoices when they are finalized" (Settings › Automation): when the user finalizes an invoice, its email
 * is scheduled a few minutes later (so it can still be stopped) or queued at once. Saving a draft never sends;
 * each invoice is sent this way at most once, however often it is finalized.
 */
class SendOnFinalize
{
    public function __construct(private readonly InvoiceEmailService $emails, private readonly AutomationLog $log) {}

    public function handle(int $invoiceId): void
    {
        $invoice = Invoice::with('user')->find($invoiceId);
        if ($invoice === null || $invoice->status !== InvoiceStatus::Finalized) {
            return;
        }
        $user = $invoice->user;
        $settings = $user->automation();
        if (! $settings->send_on_finalize) {
            return;
        }

        $to = trim((string) ($invoice->recipient_details['email'] ?? ''));
        if ($to === '') {
            $this->notSent($invoice, 'it has no recipient email address.');

            return;
        }

        $data = AutomatedEmail::data($user, $to, "finalized-{$invoice->id}");
        try {
            $delivery = $settings->finalize_send_delay > 0
                ? $this->emails->schedule($user, $invoice, $data, now()->addMinutes($settings->finalize_send_delay)->startOfMinute(), EmailSource::Finalized)
                : $this->emails->queue($user, $invoice, $data, EmailSource::Finalized);
        } catch (ValidationException $invalid) {
            $this->notSent($invoice, collect($invalid->errors())->flatten()->first());

            return;
        }

        if ($delivery->wasRecentlyCreated) {
            $type = $delivery->scheduled_at ? AutomationEventType::EmailScheduled : AutomationEventType::EmailQueued;
            $when = $delivery->scheduled_at ? "in {$settings->finalize_send_delay} minutes" : 'now';
            $this->log->record($user->id, $type, "Invoice {$invoice->invoice_number} was finalized; its email to {$to} goes out {$when}", invoice: $invoice, delivery: $delivery);
        }
    }

    private function notSent(Invoice $invoice, string $reason): void
    {
        $this->log->record($invoice->user_id, AutomationEventType::EmailNotSent, "Invoice {$invoice->invoice_number} was finalized but not emailed: {$reason}", invoice: $invoice);
        $this->log->notifyFailure($invoice->user, "Invoice {$invoice->invoice_number} was not emailed", "It was finalized, but not emailed: {$reason}", "/invoices/{$invoice->id}");
    }
}
