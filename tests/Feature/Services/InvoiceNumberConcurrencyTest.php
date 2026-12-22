<?php

namespace Tests\Feature\Services;

use App\Models\Invoice;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Process\Pool;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use PHPUnit\Framework\Attributes\Group;
use Tests\TestCase;

/**
 * Real parallel processes creating invoices for the same user at once. Needs MySQL: SQLite serializes writers
 * and the test transaction of RefreshDatabase would hide rows from the workers. Run it with
 * DB_CONNECTION=mysql DB_DATABASE=invoice_generator_test php artisan test --group=mysql
 */
#[Group('mysql')]
class InvoiceNumberConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private const WORKERS = 6;

    private const INVOICES_PER_WORKER = 8;

    public function test_concurrent_creation_never_assigns_the_same_number_twice(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('Needs MySQL for real row locks between processes.');
        }

        $user = User::factory()->create();
        $environment = [
            'APP_ENV' => 'testing',
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => config('database.connections.mysql.host'),
            'DB_PORT' => (string) config('database.connections.mysql.port'),
            'DB_DATABASE' => config('database.connections.mysql.database'),
            'DB_USERNAME' => config('database.connections.mysql.username'),
            'DB_PASSWORD' => (string) config('database.connections.mysql.password'),
        ];

        $results = Process::pool(function (Pool $pool) use ($user, $environment): void {
            for ($i = 0; $i < self::WORKERS; $i++) {
                $pool->path(base_path())->env($environment)->timeout(120)
                    ->command([PHP_BINARY, 'tests/Support/create-invoices.php', (string) $user->id, (string) self::INVOICES_PER_WORKER]);
            }
        })->start()->wait();

        $numbers = [];
        foreach ($results as $result) {
            $this->assertTrue($result->successful(), $result->errorOutput());
            array_push($numbers, ...json_decode($result->output(), true, flags: JSON_THROW_ON_ERROR));
        }

        $total = self::WORKERS * self::INVOICES_PER_WORKER;
        $this->assertCount($total, array_unique($numbers));
        $this->assertSame($total, Invoice::whereBelongsTo($user)->distinct()->count('invoice_number'));

        $expected = array_map(fn (int $n): string => sprintf('INV-2026-%04d', $n), range(1, $total));
        sort($numbers);
        $this->assertSame($expected, $numbers);
    }
}
