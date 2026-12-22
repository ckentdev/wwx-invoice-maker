<?php

namespace App\Console\Commands;

use App\Services\Automation\AutomationHealth;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * For monitoring: exits with 1 when the scheduler has stopped, the queue worker is not taking jobs, or failed jobs
 * have piled up, so an uptime check or cron alert can call it. `--json` prints the details.
 */
#[Signature('automations:health {--json : Print the status as JSON} {--max-failed=0 : Failed jobs allowed before reporting unhealthy}')]
#[Description('Check that the scheduler and queue worker are running')]
class AutomationHealthCheck extends Command
{
    public function handle(AutomationHealth $health): int
    {
        $status = $health->status();
        $problems = array_values(array_filter([
            $status['scheduler_running'] ? null : 'The scheduler has not run in the last 3 minutes (php artisan schedule:work, or a cron entry for schedule:run).',
            $status['worker_running'] === false ? "A job has waited {$status['oldest_job_waiting_seconds']} seconds: no queue worker is taking jobs (php artisan queue:work)." : null,
            $status['failed_jobs'] > (int) $this->option('max-failed') ? "{$status['failed_jobs']} failed jobs (php artisan queue:failed)." : null,
        ]));

        if ($this->option('json')) {
            $this->line((string) json_encode([...$status, 'healthy' => $problems === [], 'problems' => $problems], JSON_PRETTY_PRINT));
        } elseif ($problems === []) {
            $this->components->info('Scheduler and queue worker are running.');
        } else {
            foreach ($problems as $problem) {
                $this->components->error($problem);
            }
        }

        return $problems === [] ? self::SUCCESS : self::FAILURE;
    }
}
