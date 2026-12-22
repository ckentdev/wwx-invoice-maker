<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Recurring invoices: queue a run for every due date. Runs on one server at a time; a missed or doubled tick
// cannot create duplicates (see RecurringInvoicePlanner). Needs the scheduler: php artisan schedule:work (or a
// cron entry running php artisan schedule:run every minute) plus a queue worker.
Schedule::command('recurring-invoices:dispatch')->everyMinute()->withoutOverlapping()->onOneServer();

// Scheduled invoice emails: queue each one whose time has come. Each email is claimed under a lock, so a doubled
// tick never queues it twice. Also leaves the heartbeat that tells the app the scheduler is running.
Schedule::command('invoice-emails:dispatch-scheduled')->everyMinute()->withoutOverlapping()->onOneServer();

// Re-queue recurring runs and emails whose queue job was lost (never attempted after 15 minutes), and mark emails
// abandoned mid-send as failed. Safe to run any time: the jobs claim their work under a lock.
Schedule::command('automations:recover')->everyFiveMinutes()->withoutOverlapping()->onOneServer();
