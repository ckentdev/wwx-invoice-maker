<?php

namespace App\Console\Commands;

use App\Services\Automation\AutomationRecovery;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Re-queues recurring runs and emails whose queue job was lost, and marks emails abandoned mid-send as failed.
 * Scheduled every five minutes (see routes/console.php); safe to run at any time.
 */
#[Signature('automations:recover')]
#[Description('Re-queue automation work whose queue job was lost')]
class RecoverAutomations extends Command
{
    public function handle(AutomationRecovery $recovery): int
    {
        $result = $recovery->recover();
        $this->components->info("Re-queued {$result['runs']} recurring runs and {$result['emails']} emails; {$result['abandoned']} emails abandoned mid-send marked failed.");

        return self::SUCCESS;
    }
}
