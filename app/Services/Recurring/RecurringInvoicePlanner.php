<?php

namespace App\Services\Recurring;

use App\Enums\ApprovalStatus;
use App\Enums\AutomationEventType;
use App\Enums\EmailSource;
use App\Enums\RecurringRuleStatus;
use App\Enums\RecurringRunStatus;
use App\Jobs\GenerateRecurringInvoice;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Services\Automation\AutomatedEmail;
use App\Services\Automation\AutomationLog;
use App\Services\Email\InvoiceEmailService;
use App\Support\LocalTime;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Turns due occurrences into runs and keeps each rule's next run date current.
 *
 * Each occurrence becomes exactly one run: the rule row is locked while its due runs are created, and a unique
 * key on (rule, occurrence) makes a second scheduler, or the same one running twice, find the run already there.
 * Generation happens afterwards in GenerateRecurringInvoice, one job per run.
 */
class RecurringInvoicePlanner
{
    public function __construct(private readonly AutomationLog $log, private readonly InvoiceEmailService $emails) {}

    /** At most this many missed occurrences are made up after a pause in scheduling; older ones are skipped. */
    public const MAX_CATCH_UP = 12;

    /**
     * Create runs for the rule's occurrences that are due and move its next run on. Returns how many runs were
     * created.
     */
    public function catchUp(int $ruleId, ?CarbonInterface $now = null): int
    {
        $now = CarbonImmutable::instance($now ?? now());

        return DB::transaction(function () use ($ruleId, $now): int {
            $rule = RecurringInvoiceRule::query()->with('user')->lockForUpdate()->find($ruleId);
            if ($rule === null || $rule->status !== RecurringRuleStatus::Active || $rule->next_run_at === null || $rule->next_run_at->greaterThan($now)) {
                return 0;
            }

            $schedule = RecurrenceSchedule::forRule($rule);
            $created = 0;
            $next = CarbonImmutable::instance($rule->next_run_at);

            // Dates missed by longer than the account's grace period are not made up (Settings › Automation).
            $cutoff = $now->subDays($rule->user->automation()->catch_up_days);
            if ($next->lessThan($cutoff)) {
                $this->log->record($rule->user_id, AutomationEventType::GenerationSkipped, "“{$rule->name}”: dates from ".LocalTime::format($next, $rule->timezone).' were missed by more than the grace period and skipped.', rule: $rule);
                $next = $schedule->nextAfter($cutoff->subSecond());
            }

            while ($next !== null && $next->lessThanOrEqualTo($now)) {
                if ($created >= self::MAX_CATCH_UP) {
                    Log::warning('Recurring invoice skipped missed occurrences', ['rule' => $rule->id, 'from' => $next->toIso8601String()]);
                    $this->log->record($rule->user_id, AutomationEventType::GenerationSkipped, "“{$rule->name}”: more than ".self::MAX_CATCH_UP.' dates were missed; dates from '.LocalTime::format($next, $rule->timezone).' were skipped.', rule: $rule);
                    $next = $schedule->nextAfter($now);
                    break;
                }
                if ($this->createRun($rule, $next, 'scheduled') !== null) {
                    $created++;
                }
                $next = $schedule->nextAfter($next);
            }

            $rule->next_run_at = $next;
            if ($next === null) {
                $rule->status = RecurringRuleStatus::Completed;
            }
            $rule->save();

            return $created;
        }, 3);
    }

    /**
     * Make an invoice now, outside the schedule. The schedule itself is unchanged.
     */
    public function runNow(RecurringInvoiceRule $rule): RecurringInvoiceRun
    {
        if (in_array($rule->status, [RecurringRuleStatus::Canceled, RecurringRuleStatus::Completed], true)) {
            throw ValidationException::withMessages(['rule' => 'This recurring invoice has ended. Duplicate it to start a new schedule.']);
        }
        // Validate before queuing, so a broken setup is reported here rather than as a failed run.
        RecurringInvoiceConfig::validate(RecurringInvoiceConfig::payload($rule, CarbonImmutable::now($rule->timezone)->startOfDay()), $rule->user);

        return DB::transaction(function () use ($rule): RecurringInvoiceRun {
            $at = CarbonImmutable::now()->startOfSecond();

            // Two clicks in the same second are the same request.
            return $this->createRun($rule, $at, 'manual') ?? RecurringInvoiceRun::query()->where('recurring_invoice_rule_id', $rule->id)->where('scheduled_for', $at)->firstOrFail();
        });
    }

    /**
     * Run a failed occurrence again. Only failed runs can be retried; a run that made an invoice never runs again.
     */
    public function retry(RecurringInvoiceRun $run): RecurringInvoiceRun
    {
        return DB::transaction(function () use ($run): RecurringInvoiceRun {
            $locked = RecurringInvoiceRun::query()->lockForUpdate()->findOrFail($run->id);
            if ($locked->status !== RecurringRunStatus::Failed) {
                throw ValidationException::withMessages(['run' => 'Only a failed run can be retried.']);
            }
            $locked->forceFill(['status' => RecurringRunStatus::Pending, 'error_message' => null, 'completed_at' => null])->save();
            GenerateRecurringInvoice::dispatch($locked->id)->afterCommit();

            return $locked;
        });
    }

    /**
     * Approve an invoice made for review: its email is queued now, or scheduled when a time is given. The run's
     * own idempotency key means approving twice never sends twice.
     */
    public function approve(RecurringInvoiceRun $run, ?CarbonInterface $sendAt = null): RecurringInvoiceRun
    {
        return DB::transaction(function () use ($run, $sendAt): RecurringInvoiceRun {
            $locked = RecurringInvoiceRun::query()->lockForUpdate()->findOrFail($run->id);
            if ($locked->approval_status !== ApprovalStatus::Awaiting) {
                throw ValidationException::withMessages(['run' => 'This invoice is not waiting for review.']);
            }
            $invoice = $locked->invoice()->first();
            $rule = $locked->rule()->with('user')->first();
            if ($invoice === null || $invoice->trashed() || $rule === null) {
                throw ValidationException::withMessages(['run' => 'The invoice was deleted, so there is nothing to send.']);
            }
            $to = trim((string) ($invoice->recipient_details['email'] ?? ''));
            if ($to === '') {
                throw ValidationException::withMessages(['run' => 'The invoice has no recipient email address. Add one to the invoice first.']);
            }

            $data = AutomatedEmail::data($rule->user, $to, "recurring-run-{$locked->id}");
            $delivery = $sendAt === null
                ? $this->emails->queue($rule->user, $invoice, $data, EmailSource::Recurring)
                : $this->emails->schedule($rule->user, $invoice, $data, $sendAt, EmailSource::Recurring);

            $locked->forceFill(['approval_status' => ApprovalStatus::Approved, 'approved_at' => now(), 'email_delivery_id' => $delivery->id])->save();
            $when = $sendAt === null ? 'now' : 'for '.LocalTime::format($sendAt, $rule->user->automation()->timezone);
            $this->log->record($rule->user_id, AutomationEventType::ReviewApproved, "Invoice {$invoice->invoice_number} approved; its email to {$to} is sent {$when}", rule: $rule, run: $locked, invoice: $invoice, delivery: $delivery);

            return $locked;
        });
    }

    /**
     * Keep an invoice made for review without emailing it. It stays a draft the user can send by hand.
     */
    public function dismiss(RecurringInvoiceRun $run): RecurringInvoiceRun
    {
        return DB::transaction(function () use ($run): RecurringInvoiceRun {
            $locked = RecurringInvoiceRun::query()->lockForUpdate()->findOrFail($run->id);
            if ($locked->approval_status !== ApprovalStatus::Awaiting) {
                throw ValidationException::withMessages(['run' => 'This invoice is not waiting for review.']);
            }
            $locked->forceFill(['approval_status' => ApprovalStatus::Dismissed])->save();
            $number = $locked->invoice()->value('invoice_number') ?? 'The invoice';
            $this->log->record($locked->user_id, AutomationEventType::ReviewDismissed, "{$number} kept as a draft without emailing it", run: $locked, invoice: $locked->invoice()->first());

            return $locked;
        });
    }

    /**
     * Point the rule at its next occurrence after now: after creating it, editing its schedule or resuming it.
     * Occurrences missed while paused are not made up.
     */
    public function reschedule(RecurringInvoiceRule $rule, ?CarbonInterface $now = null): void
    {
        if ($rule->status !== RecurringRuleStatus::Active) {
            return;
        }
        $next = RecurrenceSchedule::forRule($rule)->nextAfter($now ?? now());
        $rule->next_run_at = $next;
        if ($next === null) {
            $rule->status = RecurringRuleStatus::Completed;
        }
    }

    private function createRun(RecurringInvoiceRule $rule, CarbonImmutable $at, string $kind): ?RecurringInvoiceRun
    {
        $key = "rule:{$rule->id}:{$at->utc()->format('Y-m-d\TH:i:s\Z')}";
        $inserted = RecurringInvoiceRun::query()->insertOrIgnore([
            'recurring_invoice_rule_id' => $rule->id,
            'user_id' => $rule->user_id,
            'scheduled_for' => $at->utc()->toDateTimeString(),
            'kind' => $kind,
            'status' => RecurringRunStatus::Pending->value,
            'idempotency_key' => $key,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        if ($inserted === 0) {
            return null;
        }

        $run = RecurringInvoiceRun::query()->where('idempotency_key', $key)->firstOrFail();
        GenerateRecurringInvoice::dispatch($run->id)->afterCommit();

        return $run;
    }
}
