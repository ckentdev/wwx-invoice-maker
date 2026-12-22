<?php

namespace Tests\Feature\Hardening;

use App\Enums\ApprovalStatus;
use App\Enums\EmailDeliveryStatus;
use App\Enums\RecurringRunStatus;
use App\Jobs\SendInvoiceEmail;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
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
 * Real parallel processes against MySQL row locks: dispatchers releasing scheduled emails, users approving the same
 * review, and workers generating invoices for several schedules at once. Run with
 * DB_CONNECTION=mysql DB_DATABASE=invoice_generator_test php artisan test --group=mysql
 */
#[Group('mysql')]
class AutomationConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private const PROCESSES = 6;

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('Needs MySQL for real row locks between processes.');
        }
    }

    public function test_parallel_dispatchers_queue_each_due_email_exactly_once(): void
    {
        $user = User::factory()->create();
        $deliveries = collect(range(1, 5))->map(function (int $n) use ($user): InvoiceEmailDelivery {
            $delivery = InvoiceEmailDelivery::factory()->for(Invoice::factory()->for($user)->hasItems(1)->create())->create(['user_id' => $user->id, 'idempotency_key' => "parallel-{$n}"]);
            $delivery->forceFill(['status' => EmailDeliveryStatus::Pending, 'scheduled_at' => now()->subMinute()])->save();

            return $delivery;
        });

        $this->parallel(self::PROCESSES, fn (Pool $pool, array $env) => $pool->path(base_path())->env($env)->timeout(120)->command([PHP_BINARY, 'artisan', 'invoice-emails:dispatch-scheduled']));

        foreach ($deliveries as $delivery) {
            $this->assertSame(EmailDeliveryStatus::Queued, $delivery->fresh()->status);
        }
        $jobs = DB::table('jobs')->pluck('payload')->filter(fn (string $payload): bool => json_decode($payload, true)['displayName'] === SendInvoiceEmail::class);
        $this->assertCount(5, $jobs, 'Each due email is queued once, however many dispatchers ran.');
    }

    public function test_approving_the_same_review_at_once_queues_one_email(): void
    {
        $user = User::factory()->create();
        $user->emailSetting()->create(['provider' => 'system']);
        $rule = RecurringInvoiceRule::factory()->for($user)->create(['auto_send' => true, 'requires_approval' => true]);
        $invoice = Invoice::factory()->for($user)->hasItems(1)->create(['recipient_details' => ['name' => 'Ada', 'email' => 'ada@acme.test']]);
        $run = new RecurringInvoiceRun;
        $run->forceFill([
            'recurring_invoice_rule_id' => $rule->id,
            'user_id' => $user->id,
            'scheduled_for' => now(),
            'kind' => 'scheduled',
            'status' => RecurringRunStatus::Succeeded,
            'approval_status' => ApprovalStatus::Awaiting,
            'invoice_id' => $invoice->id,
            'idempotency_key' => 'approve-race',
        ])->save();

        $this->parallel(self::PROCESSES, fn (Pool $pool, array $env) => $pool->path(base_path())->env($env)->timeout(120)->command([PHP_BINARY, 'tests/Support/approve-run.php', (string) $run->id]));

        $this->assertSame(1, InvoiceEmailDelivery::where('invoice_id', $invoice->id)->count());
        $this->assertSame(ApprovalStatus::Approved, $run->fresh()->approval_status);
    }

    public function test_parallel_workers_on_several_schedules_give_every_invoice_its_own_number(): void
    {
        $user = User::factory()->create();
        $runs = collect();
        foreach (range(1, 3) as $n) {
            $rule = RecurringInvoiceRule::factory()->for($user)->create(['name' => "Rule {$n}"]);
            foreach (range(1, 2) as $occurrence) {
                $run = new RecurringInvoiceRun;
                $run->forceFill([
                    'recurring_invoice_rule_id' => $rule->id,
                    'user_id' => $user->id,
                    'scheduled_for' => now()->subDays($occurrence),
                    'kind' => 'scheduled',
                    'status' => RecurringRunStatus::Pending,
                    'idempotency_key' => "rule-{$n}-{$occurrence}",
                ])->save();
                $runs->push($run);
            }
        }

        // Every run is worked on by two processes at once: twelve workers in all.
        $ids = $runs->pluck('id')->flatMap(fn (int $id): array => [$id, $id])->values()->all();
        $this->parallel(count($ids), fn (Pool $pool, array $env, int $i) => $pool->path(base_path())->env($env)->timeout(120)->command([PHP_BINARY, 'tests/Support/generate-run.php', (string) $ids[$i]]));

        $invoices = Invoice::whereIn('recurring_run_id', $runs->pluck('id'))->get();
        $this->assertCount(6, $invoices);
        $this->assertCount(6, $invoices->pluck('invoice_number')->unique());
        $this->assertSame(6, RecurringInvoiceRun::whereIn('id', $runs->pluck('id'))->where('status', RecurringRunStatus::Succeeded)->count());
    }

    /**
     * @param  callable(Pool, array<string, string>, int): mixed  $command
     */
    private function parallel(int $processes, callable $command): void
    {
        $env = [
            'APP_ENV' => 'testing',
            // Jobs the processes dispatch stay in the jobs table, so nothing is sent and they can be counted.
            'QUEUE_CONNECTION' => 'database',
            'MAIL_MAILER' => 'array',
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => config('database.connections.mysql.host'),
            'DB_PORT' => (string) config('database.connections.mysql.port'),
            'DB_DATABASE' => config('database.connections.mysql.database'),
            'DB_USERNAME' => config('database.connections.mysql.username'),
            'DB_PASSWORD' => (string) config('database.connections.mysql.password'),
        ];
        $results = Process::pool(function (Pool $pool) use ($command, $env, $processes): void {
            for ($i = 0; $i < $processes; $i++) {
                $command($pool, $env, $i);
            }
        })->start()->wait();

        foreach ($results as $result) {
            $this->assertTrue($result->successful(), $result->errorOutput().$result->output());
        }
    }
}
