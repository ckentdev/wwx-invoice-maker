<?php

/*
 * Worker for InvoiceNumberConcurrencyTest: boots the app and creates invoices for one user through the real
 * InvoiceWriter, printing the allocated numbers as JSON. Usage: php create-invoices.php <user-id> <count>
 */

use App\Models\User;
use App\Services\InvoiceWriter;
use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[, $userId, $count] = $argv;
$user = User::findOrFail((int) $userId);
$writer = $app->make(InvoiceWriter::class);

$numbers = [];
try {
    for ($i = 0; $i < (int) $count; $i++) {
        $numbers[] = $writer->create($user, [
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Worker'],
            'recipient_details' => ['name' => 'Client'],
            'items' => [['description' => 'Line', 'quantity' => '1', 'unit_price' => '1']],
        ])->invoice_number;
    }
} catch (Throwable $exception) {
    fwrite(STDERR, $exception->getMessage());
    exit(1);
}

echo json_encode($numbers);
