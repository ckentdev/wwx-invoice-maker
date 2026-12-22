<?php

namespace Tests\Feature\Api\V1;

use App\Models\Invoice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceNumberSettingControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-10-27');
    }

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/invoice-number-settings')->assertUnauthorized();
        $this->postJson('/api/v1/invoice-numbers/preview')->assertUnauthorized();
    }

    public function test_shows_defaults_and_the_next_number_for_a_new_user(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/invoice-number-settings')
            ->assertOk()
            ->assertExactJson(['data' => [
                'prefix' => 'INV',
                'separator' => '-',
                'segment' => 'year',
                'padding_length' => 4,
                'suffix' => null,
                'reset_period' => 'never',
                'start_number' => 1,
                'next_number' => 1,
                'next_preview' => 'INV-2026-0001',
            ]]);
    }

    public function test_saves_the_format_and_moves_the_counter(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->putJson('/api/v1/invoice-number-settings', [
            'prefix' => 'BILL',
            'separator' => '/',
            'segment' => 'none',
            'padding_length' => 5,
            'suffix' => null,
            'reset_period' => 'never',
            'start_number' => 1,
            'next_number' => 250,
        ])
            ->assertOk()
            ->assertJsonPath('data.next_number', 250)
            ->assertJsonPath('data.next_preview', 'BILL/00250');

        $this->assertDatabaseHas('invoice_number_settings', ['user_id' => $user->id, 'prefix' => 'BILL', 'padding_length' => 5]);
    }

    public function test_preview_skips_numbers_already_used(): void
    {
        $user = User::factory()->create();
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001']);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/invoice-number-settings')->assertJsonPath('data.next_preview', 'INV-2026-0002');
    }

    public function test_preview_endpoint_applies_unsaved_overrides_without_saving(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/v1/invoice-numbers/preview', ['prefix' => 'Q', 'segment' => 'year_month', 'invoice_date' => '2027-02-01'])
            ->assertOk()
            ->assertJsonPath('data.invoice_number', 'Q-202702-0001');

        $this->assertDatabaseMissing('invoice_number_settings', ['user_id' => $user->id]);
    }

    public function test_rejects_characters_outside_the_allowed_set_in_the_prefix_with_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->putJson('/api/v1/invoice-number-settings', [
            'prefix' => '<b>',
            'separator' => '-',
            'segment' => 'year',
            'padding_length' => 4,
            'reset_period' => 'never',
            'start_number' => 1,
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['prefix' => 'Use letters, numbers and # / . _ - only.']);
    }
}
