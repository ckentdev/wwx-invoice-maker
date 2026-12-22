<?php

/*
 * Worker for RecurringInvoiceConcurrencyTest: boots the app and runs the generation job for one recurring
 * invoice run, in this process. Usage: php generate-run.php <run-id>
 */

use App\Jobs\GenerateRecurringInvoice;
use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    GenerateRecurringInvoice::dispatchSync((int) $argv[1]);
} catch (Throwable $exception) {
    fwrite(STDERR, $exception->getMessage());
    exit(1);
}
