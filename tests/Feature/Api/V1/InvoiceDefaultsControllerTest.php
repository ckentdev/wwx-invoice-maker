<?php

namespace Tests\Feature\Api\V1;

use App\Models\AccountSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceDefaultsControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/invoices/defaults')->assertUnauthorized();
    }

    public function test_builds_a_blank_invoice_from_the_users_settings_without_saving(): void
    {
        $user = User::factory()->create();
        AccountSetting::factory()->for($user)->create([
            'default_currency' => 'JPY',
            'default_decimal_places' => 0,
            'payment_terms_days' => 14,
            'default_notes' => 'Thank you!',
        ]);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/invoices/defaults?invoice_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.invoice_number_preview', 'INV-2026-0001')
            ->assertJsonPath('data.invoice_date', '2026-10-27')
            ->assertJsonPath('data.due_date', '2026-11-10')
            ->assertJsonPath('data.currency', 'JPY')
            ->assertJsonPath('data.decimal_places', 0)
            ->assertJsonPath('data.notes', 'Thank you!');

        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('invoice_number_sequences', 0);
    }
}
