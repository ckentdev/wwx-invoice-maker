<?php

/*
 * Worker for AutomationConcurrencyTest: boots the app and approves one recurring run that waits for review, in
 * this process. A refusal because another process approved it first is the expected outcome, not an error.
 * Usage: php approve-run.php <run-id>
 */

use App\Models\RecurringInvoiceRun;
use App\Services\Recurring\RecurringInvoicePlanner;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Validation\ValidationException;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    $app->make(RecurringInvoicePlanner::class)->approve(RecurringInvoiceRun::findOrFail((int) $argv[1]));
} catch (ValidationException) {
    exit(0);
} catch (Throwable $exception) {
    fwrite(STDERR, $exception->getMessage());
    exit(1);
}
