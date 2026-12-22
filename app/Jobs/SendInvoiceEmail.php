<?php

namespace App\Jobs;

use App\Enums\AutomationEventType;
use App\Enums\EmailDeliveryStatus;
use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Exceptions\PdfRenderingException;
use App\Mail\InvoiceMail;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Services\Automation\AutomationLog;
use App\Services\Email\EmailFailure;
use App\Services\Email\InvoiceEmailService;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\InvoiceActivity;
use App\Services\Pdf\InvoicePdf;
use App\Support\InvoiceFormatter;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Sends one queued invoice email.
 *
 * The delivery row is claimed under a lock and moved to "sending" before anything is sent, so a second copy of
 * this job (a duplicate dispatch, or a retry clicked twice) finds it already taken and does nothing. If an attempt
 * dies part-way through sending, a later run finds it still "sending" well past the job timeout: the email may or
 * may not have gone out, so it is marked failed with that explanation instead of being sent again automatically.
 */
class SendInvoiceEmail implements ShouldQueue
{
    use Queueable;

    public int $timeout = 180;

    /**
     * An email that has been "sending" for less than this is still being sent by another attempt (a duplicate
     * dispatch, or a retry handed out while the first attempt runs): leave it alone. Older than this, the attempt
     * that was sending it has died. Longer than the job timeout, shorter than the queue's retry_after (240).
     */
    public const SENDING_GRACE_SECONDS = 210;

    public function __construct(public readonly int $deliveryId) {}

    public function tries(): int
    {
        return max(1, (int) config('invoices.email.max_attempts'));
    }

    public function handle(InvoicePdf $pdfs, InvoiceMailerFactory $mailers, InvoiceActivity $activity): void
    {
        $delivery = $this->claim($activity);
        if ($delivery === null) {
            return;
        }

        $invoice = Invoice::with(['items', 'user.emailSetting'])->find($delivery->invoice_id);
        if ($invoice === null) {
            $this->fail($delivery, $activity, 'The invoice was deleted, so the email was not sent.');

            return;
        }

        try {
            $pdf = null;
            if ($delivery->attach_pdf) {
                try {
                    $pdf = $pdfs->render($invoice);
                } catch (PdfRenderingException) {
                    $pdf = null;
                }
                // Never send an email that says a PDF is attached when it is not.
                if ($pdf === null || ! str_starts_with($pdf, '%PDF-')) {
                    $this->fail($delivery, $activity, 'The invoice PDF could not be created, so the email was not sent.');

                    return;
                }
                $activity->log($invoice, InvoiceActivityType::PdfGenerated, 'PDF generated for the email', ['delivery_id' => $delivery->id]);
            }

            $outgoing = $mailers->for($invoice->user);
            $sent = $outgoing->mailer->to($delivery->recipient_email)->send(new InvoiceMail(
                fromEmail: $outgoing->fromEmail,
                fromName: $outgoing->fromName,
                replyToEmail: $outgoing->replyTo,
                subjectLine: $delivery->subject,
                messageText: $delivery->rendered_body,
                summary: $this->summary($invoice),
                ccAddresses: $delivery->cc ?? [],
                bccAddresses: $delivery->bcc ?? [],
                pdf: $pdf,
                pdfName: $invoice->invoice_number ? preg_replace('/[^A-Za-z0-9._-]+/', '-', (string) $invoice->invoice_number).'.pdf' : 'invoice.pdf',
            ));
        } catch (Throwable $error) {
            $failure = EmailFailure::from($error);
            if ($failure->transient && $this->attempts() < $this->tries()) {
                $delivery->forceFill(['status' => EmailDeliveryStatus::Queued, 'last_error' => $failure->message])->save();
                $activity->log($invoice, InvoiceActivityType::EmailFailed, "Email to {$delivery->recipient_email} could not be sent yet; it will be tried again", ['delivery_id' => $delivery->id, 'error' => $failure->message, 'will_retry' => true]);
                $backoff = config('invoices.email.backoff');
                $this->release($backoff[min($this->attempts() - 1, count($backoff) - 1)] ?? 60);

                return;
            }
            $this->fail($delivery, $activity, $failure->message, $invoice);

            return;
        }

        $delivery->forceFill([
            'status' => EmailDeliveryStatus::Sent,
            'sent_at' => now(),
            'provider_message_id' => $sent?->getMessageId(),
            'last_error' => null,
        ])->save();
        $activity->log($invoice, InvoiceActivityType::EmailSent, "Email sent to {$delivery->recipient_email}", ['delivery_id' => $delivery->id]);
        if (self::automated($delivery)) {
            app(AutomationLog::class)->record($delivery->user_id, AutomationEventType::EmailSent, "Invoice {$invoice->invoice_number} emailed to {$delivery->recipient_email}", invoice: $invoice, delivery: $delivery);
        }

        // Sending is what makes an invoice "sent". The lock version is left alone: this is not an edit of the
        // invoice's content, and an open editor keeps working (a stale status from it cannot undo Sent).
        $invoice->refresh();
        if (in_array($invoice->status, [InvoiceStatus::Draft, InvoiceStatus::Finalized, InvoiceStatus::Scheduled], true)) {
            $from = $invoice->status;
            Invoice::query()->whereKey($invoice->id)->update(['status' => InvoiceStatus::Sent->value]);
            $activity->log($invoice, InvoiceActivityType::StatusChanged, "Status changed from {$from->label()} to Sent", ['from' => $from->value, 'to' => InvoiceStatus::Sent->value]);
        }
    }

    /**
     * The queue gave up on the job (it timed out or crashed): make sure the email does not look like it is still on
     * its way.
     */
    public function failed(?Throwable $error): void
    {
        $delivery = InvoiceEmailDelivery::find($this->deliveryId);
        if ($delivery && in_array($delivery->status, [EmailDeliveryStatus::Queued, EmailDeliveryStatus::Sending], true)) {
            $message = $delivery->status === EmailDeliveryStatus::Sending
                ? 'Sending stopped part-way, so it is not known whether the email went out. Check with the recipient before retrying.'
                : ($delivery->last_error ?? 'The email could not be sent.');
            $this->fail($delivery, app(InvoiceActivity::class), $message);
        }
    }

    /**
     * Take the delivery for this attempt, or null when there is nothing to do.
     */
    private function claim(InvoiceActivity $activity): ?InvoiceEmailDelivery
    {
        return DB::transaction(function () use ($activity): ?InvoiceEmailDelivery {
            $delivery = InvoiceEmailDelivery::query()->lockForUpdate()->find($this->deliveryId);
            if ($delivery === null) {
                return null;
            }
            if ($delivery->status === EmailDeliveryStatus::Sending) {
                if ($delivery->sending_at?->greaterThan(now()->subSeconds(self::SENDING_GRACE_SECONDS))) {
                    return null;
                }
                $this->fail($delivery, $activity, 'Sending stopped part-way, so it is not known whether the email went out. Check with the recipient before retrying.');

                return null;
            }
            if ($delivery->status !== EmailDeliveryStatus::Queued) {
                return null;
            }

            $delivery->forceFill(['status' => EmailDeliveryStatus::Sending, 'sending_at' => now(), 'attempt_count' => $delivery->attempt_count + 1])->save();

            return $delivery;
        });
    }

    private function fail(InvoiceEmailDelivery $delivery, InvoiceActivity $activity, string $message, ?Invoice $invoice = null): void
    {
        $delivery->forceFill(['status' => EmailDeliveryStatus::Failed, 'failed_at' => now(), 'last_error' => $message])->save();
        $invoice ??= Invoice::withTrashed()->find($delivery->invoice_id);
        if ($invoice) {
            $activity->log($invoice, InvoiceActivityType::EmailFailed, "Email to {$delivery->recipient_email} failed", ['delivery_id' => $delivery->id, 'error' => $message]);
        }
        if ($delivery->scheduled_at !== null) {
            app(InvoiceEmailService::class)->restoreInvoiceStatus($delivery);
        }
        if (self::automated($delivery)) {
            $log = app(AutomationLog::class);
            $number = $invoice?->invoice_number ?? 'an invoice';
            $log->record($delivery->user_id, AutomationEventType::EmailFailed, "Email of {$number} to {$delivery->recipient_email} failed: {$message}", invoice: $invoice, delivery: $delivery);
            if ($delivery->user) {
                $log->notifyFailure($delivery->user, "Email of invoice {$number} failed", "The email to {$delivery->recipient_email} could not be sent: {$message} You can retry it from Emails.", '/emails?status=failed');
            }
        }
    }

    /**
     * Emails sent without the user at the moment of sending (scheduled, recurring, on finalizing) are part of the
     * automation history, and their failures are notified.
     */
    private static function automated(InvoiceEmailDelivery $delivery): bool
    {
        return $delivery->scheduled_at !== null || $delivery->source->automated();
    }

    /**
     * The invoice facts shown under the message.
     *
     * @return array<string, string>
     */
    private function summary(Invoice $invoice): array
    {
        $format = new InvoiceFormatter($invoice->currency, $invoice->decimal_places, $invoice->formatting ?? []);
        $summary = [
            'Invoice' => (string) $invoice->invoice_number,
            'Amount due' => $format->money($invoice->grand_total),
            'Invoice date' => $format->date($invoice->invoice_date?->toDateString()),
        ];
        if ($invoice->due_date) {
            $summary['Due date'] = $format->date($invoice->due_date->toDateString());
        }

        return $summary;
    }
}
