<?php

namespace Tests\Feature\Services;

use App\Enums\NumberResetPeriod;
use App\Enums\NumberSegment;
use App\Models\Invoice;
use App\Models\InvoiceNumberSetting;
use App\Models\User;
use App\Services\InvoiceNumberService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class InvoiceNumberServiceTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, array{array<string, mixed>, string}>
     */
    public static function formats(): array
    {
        return [
            'defaults' => [[], 'INV-2026-0042'],
            'no segment' => [['segment' => NumberSegment::None], 'INV-0042'],
            'year and month' => [['segment' => NumberSegment::YearMonth], 'INV-202610-0042'],
            'no prefix, slash' => [['prefix' => '', 'separator' => '/'], '2026/0042'],
            'suffix and padding' => [['suffix' => 'A', 'padding_length' => 6], 'INV-2026-000042-A'],
            'no separator' => [['separator' => ''], 'INV20260042'],
            'number wider than padding' => [['padding_length' => 1], 'INV-2026-42'],
        ];
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    #[DataProvider('formats')]
    public function test_formats_numbers(array $attributes, string $expected): void
    {
        $settings = (new InvoiceNumberSetting)->forceFill($attributes);

        $this->assertSame($expected, $this->service()->format($settings, 42, Carbon::parse('2026-10-27')));
    }

    public function test_allocates_consecutive_numbers_starting_at_the_start_number(): void
    {
        $user = User::factory()->create();
        InvoiceNumberSetting::factory()->for($user)->create(['start_number' => 100]);
        $date = Carbon::parse('2026-10-27');

        $this->assertSame('INV-2026-0100', $this->service()->allocate($user, $date));
        $this->assertSame('INV-2026-0101', $this->service()->allocate($user, $date));
    }

    public function test_allocation_skips_numbers_already_used_including_deleted_invoices(): void
    {
        $user = User::factory()->create();
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001']);
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0002'])->delete();

        $this->assertSame('INV-2026-0003', $this->service()->allocate($user, Carbon::parse('2026-10-27')));
    }

    public function test_numbers_of_other_users_are_not_skipped(): void
    {
        Invoice::factory()->create(['invoice_number' => 'INV-2026-0001']);
        $user = User::factory()->create();

        $this->assertSame('INV-2026-0001', $this->service()->allocate($user, Carbon::parse('2026-10-27')));
    }

    public function test_yearly_reset_starts_each_year_at_the_start_number(): void
    {
        $user = User::factory()->create();
        InvoiceNumberSetting::factory()->for($user)->create(['reset_period' => NumberResetPeriod::Yearly]);

        $this->service()->allocate($user, Carbon::parse('2026-12-30'));
        $this->assertSame('INV-2026-0002', $this->service()->allocate($user, Carbon::parse('2026-12-31')));
        $this->assertSame('INV-2027-0001', $this->service()->allocate($user, Carbon::parse('2027-01-01')));
    }

    public function test_preview_does_not_reserve_a_number(): void
    {
        $user = User::factory()->create();
        $date = Carbon::parse('2026-10-27');

        $this->assertSame('INV-2026-0001', $this->service()->preview($user, $date));
        $this->assertSame('INV-2026-0001', $this->service()->preview($user, $date));
        $this->assertSame('INV-2026-0001', $this->service()->allocate($user, $date));
        $this->assertSame('INV-2026-0002', $this->service()->preview($user, $date));
    }

    public function test_set_next_number_moves_the_current_counter(): void
    {
        $user = User::factory()->create();
        $service = $this->service();
        $date = Carbon::parse('2026-10-27');
        $service->allocate($user, $date);

        $service->setNextNumber($user, $service->settingsFor($user), 500, $date);

        $this->assertSame('INV-2026-0500', $service->allocate($user, $date));
    }

    private function service(): InvoiceNumberService
    {
        return $this->app->make(InvoiceNumberService::class);
    }
}
