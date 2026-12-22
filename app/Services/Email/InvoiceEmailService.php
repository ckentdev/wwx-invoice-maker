<?php

namespace App\Services\Email;

use App\Enums\EmailDeliveryStatus;
use App\Enums\EmailSource;
use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Jobs\SendInvoiceEmail;
use App\Models\EmailSetting;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\User;
use App\Services\InvoiceActivity;
use App\Support\LocalTime;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Queues and schedules invoice emails and handles editing, sending early, retrying and cancelling them. Sending
 * itself happens in SendInvoiceEmail on the queue; nothing here talks to a mail server.
 *
 * A scheduled email waits as "pending" and its invoice shows as Scheduled. Its subject and message keep their
 * placeholders and are filled in when it is released, so it carries the invoice's figures at the time it goes out.
 * Every state change happens under a row lock, so a scheduled email is queued at most once however many
 * dispatchers run.
 */
class InvoiceEmailService
{
    public function __construct(private readonly InvoiceActivity $activity) {}

    /**
     * Queue an email for the invoice now. The same idempotency key returns the email already queued instead of a
     * second one, so a double click or a retried request never sends twice.
     *
     * @param  array{to: string, cc?: list<string>|null, bcc?: list<string>|null, subject: string, body: string, attach_pdf: bool, template_id?: int|null, idempotency_key: string}  $data
     */
    public function queue(User $user, Invoice $invoice, array $data, EmailSource $source = EmailSource::Manual): InvoiceEmailDelivery
    {
        return $this->create($user, $invoice, $data, null, $source);
    }

    /**
     * Schedule an email for later. Until then it can be edited, sent early or canceled.
     *
     * @param  array{to: string, cc?: list<string>|null, bcc?: list<string>|null, subject: string, body: string, attach_pdf: bool, template_id?: int|null, idempotency_key: string}  $data
     */
    public function schedule(User $user, Invoice $invoice, array $data, CarbonInterface $sendAt, EmailSource $source = EmailSource::Manual): InvoiceEmailDelivery
    {
        return $this->create($user, $invoice, $data, $sendAt, $source);
    }

    /**
     * Queue a scheduled email whose time has come. Returns false when there is nothing to do: it was already
     * queued (by another dispatcher), edited to a later time, or canceled.
     */
    public function releaseDue(int $deliveryId): bool
    {
        return DB::transaction(function () use ($deliveryId): bool {
            $delivery = InvoiceEmailDelivery::query()->lockForUpdate()->find($deliveryId);
            if ($delivery === null || $delivery->status !== EmailDeliveryStatus::Pending || $delivery->scheduled_at?->isFuture()) {
                return false;
            }
            $this->release($delivery);

            return true;
        });
    }

    /**
     * Send a scheduled email now instead of at its time.
     */
    public function sendNow(InvoiceEmailDelivery $delivery): InvoiceEmailDelivery
    {
        return DB::transaction(function () use ($delivery): InvoiceEmailDelivery {
            $locked = $this->lockPending($delivery, 'This email is no longer waiting to be sent.');
            $locked->scheduled_at = now();
            $this->release($locked);

            return $locked;
        });
    }

    /**
     * Change a scheduled email before it is sent: addresses, wording, attachment or time.
     *
     * @param  array{to: string, cc?: list<string>|null, bcc?: list<string>|null, subject: string, body: string, attach_pdf: bool}  $data
     */
    public function update(InvoiceEmailDelivery $delivery, array $data, CarbonInterface $sendAt): InvoiceEmailDelivery
    {
        return DB::transaction(function () use ($delivery, $data, $sendAt): InvoiceEmailDelivery {
            $locked = $this->lockPending($delivery, 'This email is already being sent or has finished, so it can no longer be changed.');
            $invoice = $locked->invoice;
            $values = EmailPlaceholders::values($invoice->loadMissing('user'));
            $locked->forceFill([
                'recipient_email' => $data['to'],
                'cc' => array_values($data['cc'] ?? []) ?: null,
                'bcc' => array_values($data['bcc'] ?? []) ?: null,
                'subject_template' => $data['subject'],
                'body_template' => $data['body'],
                'subject' => EmailPlaceholders::renderSubject($data['subject'], $values),
                'rendered_body' => EmailPlaceholders::render($data['body'], $values),
                'attach_pdf' => $data['attach_pdf'],
                'scheduled_at' => $sendAt,
            ])->save();
            $when = LocalTime::format($sendAt, $invoice->user->automation()->timezone);
            $this->activity->log($invoice, InvoiceActivityType::EmailScheduled, "Scheduled email to {$locked->recipient_email} changed; it goes out {$when}", ['delivery_id' => $locked->id]);

            return $locked;
        });
    }

    /**
     * Try a failed email again. Only failed emails can be retried, so one that was sent is never resent.
     */
    public function retry(InvoiceEmailDelivery $delivery): InvoiceEmailDelivery
    {
        return DB::transaction(function () use ($delivery): InvoiceEmailDelivery {
            $locked = InvoiceEmailDelivery::query()->lockForUpdate()->findOrFail($delivery->id);
            if (! $locked->status->canRetry()) {
                throw ValidationException::withMessages(['delivery' => 'Only an email that failed can be retried.']);
            }

            $locked->forceFill(['status' => EmailDeliveryStatus::Queued, 'queued_at' => now(), 'failed_at' => null])->save();
            $this->activity->log($locked->invoice, InvoiceActivityType::EmailRetried, "Email to {$locked->recipient_email} queued again", ['delivery_id' => $locked->id]);
            SendInvoiceEmail::dispatch($locked->id)->afterCommit();

            return $locked;
        });
    }

    /**
     * Stop an email that has not started sending yet. A canceled scheduled email returns its invoice to the status
     * it had before.
     */
    public function cancel(InvoiceEmailDelivery $delivery): InvoiceEmailDelivery
    {
        return DB::transaction(function () use ($delivery): InvoiceEmailDelivery {
            $locked = InvoiceEmailDelivery::query()->lockForUpdate()->findOrFail($delivery->id);
            if (! $locked->status->canCancel()) {
                throw ValidationException::withMessages(['delivery' => 'This email is already being sent or has finished, so it cannot be canceled.']);
            }

            $locked->forceFill(['status' => EmailDeliveryStatus::Canceled, 'canceled_at' => now()])->save();
            $this->activity->log($locked->invoice, InvoiceActivityType::EmailCanceled, "Email to {$locked->recipient_email} canceled", ['delivery_id' => $locked->id]);
            $this->restoreInvoiceStatus($locked);

            return $locked;
        });
    }

    /**
     * Cancel every email of the invoice that has not started sending, because the invoice itself was canceled.
     * Call inside the transaction that changes the invoice.
     */
    public function cancelForInvoice(Invoice $invoice): int
    {
        $waiting = InvoiceEmailDelivery::query()
            ->where('invoice_id', $invoice->id)
            ->whereIn('status', [EmailDeliveryStatus::Pending, EmailDeliveryStatus::Queued])
            ->lockForUpdate()
            ->get();
        foreach ($waiting as $delivery) {
            $delivery->forceFill(['status' => EmailDeliveryStatus::Canceled, 'canceled_at' => now()])->save();
            $this->activity->log($invoice, InvoiceActivityType::EmailCanceled, "Email to {$delivery->recipient_email} canceled because the invoice was canceled", ['delivery_id' => $delivery->id]);
        }

        return $waiting->count();
    }

    /**
     * After a scheduled email is canceled or fails, its invoice is no longer scheduled: it goes back to the status
     * it had before, unless another email for it is still scheduled.
     */
    public function restoreInvoiceStatus(InvoiceEmailDelivery $delivery): void
    {
        DB::transaction(function () use ($delivery): void {
            $invoice = Invoice::query()->lockForUpdate()->find($delivery->invoice_id);
            if ($invoice === null || $invoice->status !== InvoiceStatus::Scheduled) {
                return;
            }
            $stillScheduled = InvoiceEmailDelivery::query()
                ->where('invoice_id', $invoice->id)
                ->where('id', '!=', $delivery->id)
                ->whereIn('status', [EmailDeliveryStatus::Pending, EmailDeliveryStatus::Queued, EmailDeliveryStatus::Sending])
                ->exists();
            if ($stillScheduled) {
                return;
            }
            $to = $delivery->invoice_status_before ?? InvoiceStatus::Finalized;
            Invoice::query()->whereKey($invoice->id)->update(['status' => $to->value]);
            $this->activity->log($invoice, InvoiceActivityType::StatusChanged, "Status changed from Scheduled to {$to->label()}", ['from' => InvoiceStatus::Scheduled->value, 'to' => $to->value]);
        });
    }

    /**
     * @param  array{to: string, cc?: list<string>|null, bcc?: list<string>|null, subject: string, body: string, attach_pdf: bool, template_id?: int|null, idempotency_key: string}  $data
     */
    private function create(User $user, Invoice $invoice, array $data, ?CarbonInterface $sendAt, EmailSource $source): InvoiceEmailDelivery
    {
        $existing = $user->emailDeliveries()->where('idempotency_key', $data['idempotency_key'])->first();
        if ($existing) {
            return $existing;
        }

        if ($invoice->status === InvoiceStatus::Canceled) {
            throw ValidationException::withMessages(['invoice' => 'This invoice is canceled, so it cannot be emailed. Reopen it as a draft first.']);
        }
        if (! ($user->emailSetting()->first() ?? new EmailSetting)->isReady()) {
            throw ValidationException::withMessages(['email' => 'Finish setting up email sending in Settings › Email first.']);
        }

        $values = EmailPlaceholders::values($invoice->loadMissing('user'));

        try {
            return DB::transaction(function () use ($user, $invoice, $data, $values, $sendAt, $source): InvoiceEmailDelivery {
                $delivery = $user->emailDeliveries()->make([
                    'recipient_email' => $data['to'],
                    'cc' => array_values($data['cc'] ?? []) ?: null,
                    'bcc' => array_values($data['bcc'] ?? []) ?: null,
                    'subject' => EmailPlaceholders::renderSubject($data['subject'], $values),
                    'subject_template' => $data['subject'],
                    'rendered_body' => EmailPlaceholders::render($data['body'], $values),
                    'body_template' => $data['body'],
                    'attach_pdf' => $data['attach_pdf'],
                    'template_id' => $data['template_id'] ?? null,
                    'source' => $source,
                    'idempotency_key' => $data['idempotency_key'],
                ]);
                $delivery->invoice()->associate($invoice);

                if ($sendAt === null) {
                    $delivery->forceFill(['status' => EmailDeliveryStatus::Queued, 'queued_at' => now()])->save();
                    $this->activity->log($invoice, InvoiceActivityType::EmailQueued, "Email to {$delivery->recipient_email} queued", ['delivery_id' => $delivery->id]);
                    SendInvoiceEmail::dispatch($delivery->id)->afterCommit();

                    return $delivery;
                }

                $locked = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
                $delivery->forceFill(['status' => EmailDeliveryStatus::Pending, 'scheduled_at' => $sendAt])->save();
                $when = LocalTime::format($sendAt, $user->automation()->timezone);
                $this->activity->log($invoice, InvoiceActivityType::EmailScheduled, "Email to {$delivery->recipient_email} scheduled for {$when}", ['delivery_id' => $delivery->id, 'scheduled_at' => $sendAt->toIso8601String()]);
                if (in_array($locked->status, [InvoiceStatus::Draft, InvoiceStatus::Finalized], true)) {
                    $delivery->forceFill(['invoice_status_before' => $locked->status])->save();
                    Invoice::query()->whereKey($locked->id)->update(['status' => InvoiceStatus::Scheduled->value]);
                    $this->activity->log($invoice, InvoiceActivityType::StatusChanged, "Status changed from {$locked->status->label()} to Scheduled", ['from' => $locked->status->value, 'to' => InvoiceStatus::Scheduled->value]);
                }

                return $delivery;
            });
        } catch (UniqueConstraintViolationException) {
            // The same request arrived twice at once: the other one created it.
            return $user->emailDeliveries()->where('idempotency_key', $data['idempotency_key'])->firstOrFail();
        }
    }

    /**
     * Fill in the placeholders with the invoice as it is now and queue the email. The delivery must be locked.
     */
    private function release(InvoiceEmailDelivery $delivery): void
    {
        $invoice = Invoice::query()->with('user')->find($delivery->invoice_id);
        if ($invoice !== null && $delivery->subject_template !== null && $delivery->body_template !== null) {
            $values = EmailPlaceholders::values($invoice);
            $delivery->subject = EmailPlaceholders::renderSubject($delivery->subject_template, $values);
            $delivery->rendered_body = EmailPlaceholders::render($delivery->body_template, $values);
        }
        $delivery->forceFill(['status' => EmailDeliveryStatus::Queued, 'queued_at' => now()])->save();
        if ($invoice !== null) {
            $this->activity->log($invoice, InvoiceActivityType::EmailQueued, "Scheduled email to {$delivery->recipient_email} queued", ['delivery_id' => $delivery->id]);
        }
        SendInvoiceEmail::dispatch($delivery->id)->afterCommit();
    }

    private function lockPending(InvoiceEmailDelivery $delivery, string $refusal): InvoiceEmailDelivery
    {
        $locked = InvoiceEmailDelivery::query()->lockForUpdate()->findOrFail($delivery->id);
        if ($locked->status !== EmailDeliveryStatus::Pending) {
            throw ValidationException::withMessages(['delivery' => $refusal]);
        }

        return $locked;
    }
}
