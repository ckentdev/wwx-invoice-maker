<?php

namespace App\Console\Commands;

use App\Enums\EmailDeliveryStatus;
use App\Models\InvoiceEmailDelivery;
use App\Services\Automation\AutomationHealth;
use App\Services\Email\InvoiceEmailService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Queues the scheduled invoice emails whose time has come. Scheduled every minute (see routes/console.php); each
 * email is claimed under a lock, so running this twice or on several servers never queues one twice.
 */
#[Signature('invoice-emails:dispatch-scheduled')]
#[Description('Queue the scheduled invoice emails that are due')]
class DispatchScheduledEmails extends Command
{
    public function handle(InvoiceEmailService $emails, AutomationHealth $health): int
    {
        $health->beat();
        $released = 0;
        $due = InvoiceEmailDelivery::query()
            ->where('status', EmailDeliveryStatus::Pending)
            ->where('scheduled_at', '<=', now())
            ->orderBy('scheduled_at')
            ->limit(500)
            ->pluck('id');

        foreach ($due as $id) {
            if ($emails->releaseDue($id)) {
                $released++;
            }
        }

        $this->components->info("{$released} scheduled ".str('email')->plural($released).' queued.');

        return self::SUCCESS;
    }
}
