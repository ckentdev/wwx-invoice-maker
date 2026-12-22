<?php

namespace App\Services\Automation;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Whether the background machinery is running: the scheduler leaves a heartbeat every minute, and jobs that sit in
 * the queue for minutes mean no worker is taking them. Shown in the app so a stopped scheduler or worker is noticed
 * instead of automations silently doing nothing.
 */
class AutomationHealth
{
    private const HEARTBEAT = 'automation:scheduler-heartbeat';

    /** The scheduler runs every minute; this long without a beat means it is not running. */
    private const SCHEDULER_GRACE_SECONDS = 180;

    /** A job waiting this long means no worker is taking jobs. */
    private const QUEUE_GRACE_SECONDS = 120;

    public function beat(): void
    {
        Cache::forever(self::HEARTBEAT, now()->toIso8601String());
    }

    /**
     * @return array{scheduler_last_run: string|null, scheduler_running: bool, oldest_job_waiting_seconds: int|null, worker_running: bool|null, failed_jobs: int}
     */
    public function status(): array
    {
        $beat = Cache::get(self::HEARTBEAT);
        $lastRun = $beat ? CarbonImmutable::parse($beat) : null;

        $oldestAvailable = DB::table('jobs')->whereNull('reserved_at')->min('available_at');
        $waiting = $oldestAvailable !== null ? max(0, now()->getTimestamp() - (int) $oldestAvailable) : null;

        return [
            'scheduler_last_run' => $lastRun?->toIso8601String(),
            'scheduler_running' => $lastRun !== null && $lastRun->greaterThan(now()->subSeconds(self::SCHEDULER_GRACE_SECONDS)),
            'oldest_job_waiting_seconds' => $waiting,
            // Unknown with an empty queue: nothing has had to wait.
            'worker_running' => $waiting === null ? null : $waiting < self::QUEUE_GRACE_SECONDS,
            'failed_jobs' => DB::table('failed_jobs')->count(),
        ];
    }
}
