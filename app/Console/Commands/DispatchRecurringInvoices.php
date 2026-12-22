<?php

namespace App\Console\Commands;

use App\Enums\RecurringRuleStatus;
use App\Models\RecurringInvoiceRule;
use App\Services\Automation\AutomationHealth;
use App\Services\Recurring\RecurringInvoicePlanner;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Finds recurring invoices that are due and queues a run for each due date. Scheduled every minute (see
 * routes/console.php); safe to run more often or on several servers at once.
 */
#[Signature('recurring-invoices:dispatch')]
#[Description('Queue the recurring invoices that are due')]
class DispatchRecurringInvoices extends Command
{
    public function handle(RecurringInvoicePlanner $planner, AutomationHealth $health): int
    {
        $health->beat();
        $created = 0;
        $due = RecurringInvoiceRule::query()
            ->where('status', RecurringRuleStatus::Active)
            ->whereNotNull('next_run_at')
            ->where('next_run_at', '<=', now())
            ->orderBy('next_run_at')
            ->pluck('id');

        foreach ($due as $ruleId) {
            $created += $planner->catchUp($ruleId);
        }

        $this->components->info("{$created} recurring ".str('invoice')->plural($created).' queued.');

        return self::SUCCESS;
    }
}
