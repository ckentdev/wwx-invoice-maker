<?php

namespace App\Jobs;

use App\Enums\ApprovalStatus;
use App\Enums\AutomationEventType;
use App\Enums\EmailSource;
use App\Enums\InvoiceActivityType;
use App\Enums\RecurringRuleStatus;
use App\Enums\RecurringRunStatus;
use App\Models\Invoice;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Services\Automation\AutomatedEmail;
use App\Services\Automation\AutomationLog;
use App\Services\Email\InvoiceEmailService;
use App\Services\InvoiceActivity;
use App\Services\InvoiceWriter;
use App\Services\Recurring\RecurrenceSchedule;
use App\Services\Recurring\RecurringInvoiceConfig;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Makes the invoice for one run of a recurring invoice.
 *
 * Exactly one invoice per run: the invoice carries its run's id under a unique key, so even two copies of this job
 * running at once (or a retry after a crash) end up linking the same invoice instead of making a second one.
 * The invoice gets the next automatic number and its totals from the usual invoice services, and is separate from
 * the rule from then on: editing it changes neither the rule nor other invoices.
 */
class GenerateRecurringInvoice implements ShouldQueue
{
    use Queueable;

    /** Transactions here retry this many times when the database reports a deadlock. */
    private const ATTEMPTS = 3;

    public int $tries = 3;

    /** @var list<int> */
    public array $backoff = [60, 300];

    public int $timeout = 120;

    public function __construct(public readonly int $runId) {}

    public function handle(InvoiceWriter $writer, InvoiceActivity $activity, InvoiceEmailService $emails, AutomationLog $log): void
    {
        $run = $this->claim();
        if ($run === null) {
            return;
        }
        $rule = $run->rule()->with('user')->first();

        if ($rule === null || $rule->trashed() || $rule->status === RecurringRuleStatus::Canceled || ($run->kind === 'scheduled' && $rule->status === RecurringRuleStatus::Paused)) {
            $reason = $rule?->trashed() ? 'deleted' : ($rule?->status === RecurringRuleStatus::Paused ? 'paused' : 'canceled');
            $this->finish($run, RecurringRunStatus::Skipped, error: "Not generated: the recurring invoice was {$reason} before this run.");

            return;
        }

        $invoice = Invoice::withTrashed()->where('recurring_run_id', $run->id)->first();
        if ($invoice === null) {
            $invoiceDate = RecurrenceSchedule::forRule($rule)->localDate($run->scheduled_for);
            try {
                $data = RecurringInvoiceConfig::validate(RecurringInvoiceConfig::payload($rule, $invoiceDate), $rule->user);
            } catch (ValidationException $invalid) {
                $this->finish($run, RecurringRunStatus::Failed, error: 'The invoice could not be made: '.collect($invalid->errors())->flatten()->first());

                return;
            }

            try {
                $invoice = $writer->create($rule->user, $data, ['recurring_rule_id' => $rule->id, 'recurring_run_id' => $run->id]);
                $activity->log($invoice, InvoiceActivityType::Created, "Created by the recurring invoice “{$rule->name}”", ['recurring_rule_id' => $rule->id, 'run_id' => $run->id]);
            } catch (Throwable $error) {
                // Another copy of this job may have made it a moment ago: then link that invoice.
                $invoice = Invoice::withTrashed()->where('recurring_run_id', $run->id)->first();
                if ($invoice === null) {
                    $this->failOrRetry($run, $error);

                    return;
                }
            }
        }

        $note = null;
        $deliveryId = null;
        $review = $rule->auto_send && $rule->requires_approval;
        if ($rule->auto_send && ! $rule->requires_approval) {
            [$deliveryId, $note] = $this->queueEmail($rule, $invoice, $run, $emails);
        } elseif ($review) {
            $note = 'Waiting for your review before it is emailed.';
        }

        // Rule before run: the same lock order as the scheduler, so the two never deadlock (and retry if they do).
        DB::transaction(function () use ($run, $rule, $invoice, $note, $deliveryId, $review): void {
            RecurringInvoiceRule::query()->whereKey($rule->id)->update(['last_run_at' => now(), 'generated_count' => DB::raw('generated_count + 1')]);
            if ($review && $run->approval_status === null) {
                $run->approval_status = ApprovalStatus::Awaiting;
            }
            $this->finish($run, RecurringRunStatus::Succeeded, invoiceId: $invoice->id, note: $note, deliveryId: $deliveryId);
        }, self::ATTEMPTS);

        // A claimed run reaches this point once: a succeeded run is never claimed again.
        $log->record($rule->user_id, AutomationEventType::InvoiceGenerated, "“{$rule->name}” made invoice {$invoice->invoice_number}", rule: $rule, run: $run, invoice: $invoice);
        if ($review) {
            $log->record($rule->user_id, AutomationEventType::ReviewRequested, "Invoice {$invoice->invoice_number} is waiting for your review before it is emailed", rule: $rule, run: $run, invoice: $invoice);
            $log->notifyReview($rule->user, "Invoice {$invoice->invoice_number} from “{$rule->name}” was made and waits for your approval before it is emailed.");
        } elseif ($deliveryId === null && $rule->auto_send && $note !== null) {
            $log->record($rule->user_id, AutomationEventType::EmailNotSent, "Invoice {$invoice->invoice_number}: {$note}", rule: $rule, run: $run, invoice: $invoice);
            $log->notifyFailure($rule->user, "Invoice {$invoice->invoice_number} was not emailed", $note, "/invoices/{$invoice->id}");
        }
    }

    /**
     * The queue gave up (timeout or repeated crashes): the run must not look like it is still going.
     */
    public function failed(?Throwable $error): void
    {
        $run = RecurringInvoiceRun::find($this->runId);
        if ($run && in_array($run->status, [RecurringRunStatus::Pending, RecurringRunStatus::Running], true) && ! Invoice::withTrashed()->where('recurring_run_id', $run->id)->exists()) {
            $this->finish($run, RecurringRunStatus::Failed, error: 'The invoice could not be made. Retry the run.');
        }
    }

    /**
     * Take the run for this attempt. A run left "running" by a worker that died is taken again; the unique run key
     * on invoices still prevents a second invoice.
     */
    private function claim(): ?RecurringInvoiceRun
    {
        return DB::transaction(function (): ?RecurringInvoiceRun {
            $run = RecurringInvoiceRun::query()->lockForUpdate()->find($this->runId);
            if ($run === null || ! in_array($run->status, [RecurringRunStatus::Pending, RecurringRunStatus::Running], true)) {
                return null;
            }
            $run->forceFill(['status' => RecurringRunStatus::Running, 'started_at' => now(), 'attempt_count' => $run->attempt_count + 1])->save();

            return $run;
        }, self::ATTEMPTS);
    }

    private function failOrRetry(RecurringInvoiceRun $run, Throwable $error): void
    {
        Log::error('Recurring invoice run failed', ['run' => $run->id, 'exception' => $error]);
        if ($this->attempts() < $this->tries) {
            $run->forceFill(['status' => RecurringRunStatus::Pending, 'error_message' => 'Trying again shortly: the invoice could not be saved.'])->save();
            $this->release($this->backoff[min($this->attempts() - 1, count($this->backoff) - 1)]);

            return;
        }
        $this->finish($run, RecurringRunStatus::Failed, error: 'The invoice could not be saved. Retry the run.');
    }

    /**
     * Queue the email for an automatically sent invoice. Returns the delivery id, or a note when it could not be
     * queued (the invoice itself was still made).
     *
     * @return array{0: int|null, 1: string|null}
     */
    private function queueEmail(RecurringInvoiceRule $rule, Invoice $invoice, RecurringInvoiceRun $run, InvoiceEmailService $emails): array
    {
        $to = trim((string) ($invoice->recipient_details['email'] ?? ''));
        if ($to === '') {
            return [null, 'Invoice made, but not emailed: it has no recipient email address.'];
        }

        try {
            // The same run never queues a second email, even if this job runs again.
            $delivery = $emails->queue($rule->user, $invoice, AutomatedEmail::data($rule->user, $to, "recurring-run-{$run->id}"), EmailSource::Recurring);

            return [$delivery->id, null];
        } catch (ValidationException $notReady) {
            return [null, 'Invoice made, but not emailed: '.collect($notReady->errors())->flatten()->first()];
        }
    }

    private function finish(RecurringInvoiceRun $run, RecurringRunStatus $status, ?int $invoiceId = null, ?string $error = null, ?string $note = null, ?int $deliveryId = null): void
    {
        $run->forceFill([
            'status' => $status,
            'completed_at' => CarbonImmutable::now(),
            'invoice_id' => $invoiceId ?? $run->invoice_id,
            'email_delivery_id' => $deliveryId ?? $run->email_delivery_id,
            'error_message' => $error,
            'note' => $note,
        ])->save();
        if ($status === RecurringRunStatus::Failed || $status === RecurringRunStatus::Skipped) {
            $rule = $run->rule()->with('user')->first();
            $log = app(AutomationLog::class);
            $name = $rule ? "“{$rule->name}”" : 'A recurring invoice';
            if ($status === RecurringRunStatus::Skipped) {
                $log->record($run->user_id, AutomationEventType::GenerationSkipped, "{$name}: {$error}", run: $run);
            } else {
                $log->record($run->user_id, AutomationEventType::GenerationFailed, "{$name}: {$error}", run: $run);
                if ($rule?->user) {
                    $log->notifyFailure($rule->user, "{$name} could not make an invoice", "{$error} Open it to fix the problem and retry the run.", "/automations/recurring/{$rule->id}");
                }
            }
        }
    }
}
