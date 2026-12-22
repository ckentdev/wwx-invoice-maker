<?php

namespace App\Services\Automation;

use App\Enums\AutomationEventType;
use App\Enums\EmailDeliveryStatus;
use App\Enums\RecurringRunStatus;
use App\Jobs\GenerateRecurringInvoice;
use App\Jobs\SendInvoiceEmail;
use App\Models\InvoiceEmailDelivery;
use App\Models\RecurringInvoiceRun;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Picks up work whose queue job was lost: a run or email that was saved but whose job never reached the queue
 * (the process died between the commit and the push, or the queue was cleared), and an email left "sending" by a
 * worker that died without the queue noticing.
 *
 * Re-dispatching is safe because every job claims its work under a lock and does nothing when it is no longer
 * waiting: a run never makes a second invoice (unique run key) and an email is only sent from "queued". Only work
 * that was never attempted is re-dispatched, so retries already waiting in the queue with back-off are left alone.
 */
class AutomationRecovery
{
    /** Waiting this long without a single attempt means the job is not coming. */
    public const STALE_MINUTES = 15;

    public function __construct(private readonly AutomationLog $log) {}

    /**
     * @return array{runs: int, emails: int, abandoned: int}
     */
    public function recover(): array
    {
        $cutoff = now()->subMinutes(self::STALE_MINUTES);

        $runs = 0;
        $staleRuns = RecurringInvoiceRun::query()->where('status', RecurringRunStatus::Pending)->where('attempt_count', 0)->where('updated_at', '<', $cutoff)->limit(200)->pluck('id');
        foreach ($staleRuns as $id) {
            $touched = RecurringInvoiceRun::query()->whereKey($id)->where('status', RecurringRunStatus::Pending)->where('attempt_count', 0)->update(['updated_at' => now()]);
            if ($touched) {
                GenerateRecurringInvoice::dispatch($id);
                $runs++;
            }
        }

        $emails = 0;
        $staleEmails = InvoiceEmailDelivery::query()->where('status', EmailDeliveryStatus::Queued)->where('attempt_count', 0)->where('queued_at', '<', $cutoff)->limit(200)->pluck('id');
        foreach ($staleEmails as $id) {
            $touched = InvoiceEmailDelivery::query()->whereKey($id)->where('status', EmailDeliveryStatus::Queued)->where('attempt_count', 0)->update(['queued_at' => now()]);
            if ($touched) {
                SendInvoiceEmail::dispatch($id);
                $emails++;
            }
        }

        // "Sending" long past the job timeout: the worker died mid-send. The outcome is unknown, so it is never
        // sent again automatically; it is marked failed for the user to check and retry.
        $abandoned = 0;
        $stuck = InvoiceEmailDelivery::query()->where('status', EmailDeliveryStatus::Sending)->where('sending_at', '<', now()->subMinutes(30))->limit(200)->pluck('id');
        foreach ($stuck as $id) {
            $delivery = DB::transaction(function () use ($id): ?InvoiceEmailDelivery {
                $delivery = InvoiceEmailDelivery::query()->lockForUpdate()->find($id);
                if ($delivery === null || $delivery->status !== EmailDeliveryStatus::Sending) {
                    return null;
                }
                $delivery->forceFill(['status' => EmailDeliveryStatus::Failed, 'failed_at' => now(), 'last_error' => 'Sending stopped part-way, so it is not known whether the email went out. Check with the recipient before retrying.'])->save();

                return $delivery;
            });
            if ($delivery) {
                $abandoned++;
                $this->log->record($delivery->user_id, AutomationEventType::EmailFailed, "Email to {$delivery->recipient_email} stopped part-way; it is not known whether it went out", delivery: $delivery);
                if ($delivery->user) {
                    $this->log->notifyFailure($delivery->user, 'An email may not have been sent', "The email to {$delivery->recipient_email} stopped part-way. Check with the recipient, then retry it from Emails if needed.", '/emails?status=failed');
                }
            }
        }

        if ($runs + $emails + $abandoned > 0) {
            Log::warning('Recovered automation work whose queue job was lost', compact('runs', 'emails', 'abandoned'));
        }

        return compact('runs', 'emails', 'abandoned');
    }
}
