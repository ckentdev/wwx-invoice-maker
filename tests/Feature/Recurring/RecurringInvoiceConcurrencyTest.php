<?php

namespace Tests\Feature\Recurring;

use App\Enums\RecurringRunStatus;
use App\Models\Invoice;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Process\Pool;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use PHPUnit\Framework\Attributes\Group;
use Tests\TestCase;

/**
 * Real parallel processes: several schedulers at once, and several workers on the same run, must still give one
 * invoice per due date. Needs MySQL, like InvoiceNumberConcurrencyTest:
 * DB_CONNECTION=mysql DB_DATABASE=invoice_generator_test php artisan test --group=mysql
 */
#[Group('mysql')]
class RecurringInvoiceConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private const PROCESSES = 6;

    public function test_concurrent_schedulers_and_workers_create_exactly_one_invoice_per_due_date(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('Needs MySQL for real row locks between processes.');
        }

        $user = User::factory()->create();
        // Daily at 00:00 UTC from two days ago: three dates are due now.
        $rule = RecurringInvoiceRule::factory()->for($user)->create([
            'recurrence_type' => 'daily',
            'start_at' => now()->subDays(2)->toDateString(),
            'schedule_config' => ['time' => '00:00'],
            'next_run_at' => now()->subDays(2)->startOfDay(),
        ]);

        $this->parallel(fn (Pool $pool, array $env) => $pool->path(base_path())->env($env)->timeout(120)->command([PHP_BINARY, 'artisan', 'recurring-invoices:dispatch']));

        $this->assertSame(3, RecurringInvoiceRun::where('recurring_invoice_rule_id', $rule->id)->count());
        $invoices = Invoice::where('recurring_rule_id', $rule->id)->get();
        $this->assertCount(3, $invoices);
        $this->assertCount(3, $invoices->pluck('invoice_number')->unique());
        $this->assertSame(3, RecurringInvoiceRun::where('status', RecurringRunStatus::Succeeded)->count());

        // Several workers on one run at once: one invoice; the others find it already made.
        RecurringInvoiceRun::query()->insert([
            'recurring_invoice_rule_id' => $rule->id,
            'user_id' => $user->id,
            'scheduled_for' => now()->addDay()->startOfDay(),
            'kind' => 'scheduled',
            'status' => RecurringRunStatus::Pending->value,
            'idempotency_key' => 'race-test',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $run = RecurringInvoiceRun::where('idempotency_key', 'race-test')->sole();

        $this->parallel(fn (Pool $pool, array $env) => $pool->path(base_path())->env($env)->timeout(120)->command([PHP_BINARY, 'tests/Support/generate-run.php', (string) $run->id]));

        $this->assertSame(1, Invoice::where('recurring_run_id', $run->id)->count());
        $this->assertSame(4, Invoice::where('recurring_rule_id', $rule->id)->count());
        $this->assertSame(RecurringRunStatus::Succeeded, $run->fresh()->status);
    }

    /**
     * @param  callable(Pool, array<string, string>): mixed  $command
     */
    private function parallel(callable $command): void
    {
        $env = [
            'APP_ENV' => 'testing',
            'QUEUE_CONNECTION' => 'sync',
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => config('database.connections.mysql.host'),
            'DB_PORT' => (string) config('database.connections.mysql.port'),
            'DB_DATABASE' => config('database.connections.mysql.database'),
            'DB_USERNAME' => config('database.connections.mysql.username'),
            'DB_PASSWORD' => (string) config('database.connections.mysql.password'),
        ];
        $results = Process::pool(function (Pool $pool) use ($command, $env): void {
            for ($i = 0; $i < self::PROCESSES; $i++) {
                $command($pool, $env);
            }
        })->start()->wait();

        foreach ($results as $result) {
            $this->assertTrue($result->successful(), $result->errorOutput().$result->output());
        }
    }
}
