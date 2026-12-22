<?php

namespace Tests\Feature\Api\V1;

use App\Models\Asset;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AccountSettingControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/settings')->assertUnauthorized();
    }

    public function test_shows_built_in_defaults_before_anything_is_saved(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/settings')
            ->assertOk()
            ->assertJsonPath('data.default_currency', 'USD')
            ->assertJsonPath('data.payment_terms_days', 30)
            ->assertJsonPath('data.formatting', ['locale' => 'en-US', 'currency_display' => 'symbol', 'thousands_separator' => null, 'decimal_separator' => null, 'date_format' => 'medium'])
            ->assertJsonPath('data.sender_details.logo_url', null);
    }

    public function test_saves_settings_and_returns_a_signed_logo_url(): void
    {
        $user = User::factory()->create();
        $logo = Asset::factory()->for($user)->create();
        Sanctum::actingAs($user);

        $response = $this->putJson('/api/v1/settings', $this->payload([
            'default_currency' => 'PHP',
            'formatting' => ['locale' => 'en-PH', 'date_format' => 'iso'],
            'sender_details' => ['name' => 'Studio North', 'logo_asset_id' => $logo->id],
        ]));

        $response->assertOk()
            ->assertJsonPath('data.default_currency', 'PHP')
            ->assertJsonPath('data.formatting.locale', 'en-PH')
            ->assertJsonPath('data.formatting.currency_display', 'symbol')
            ->assertJsonPath('data.sender_details.logo_asset_id', $logo->id);
        $this->assertStringContainsString('signature=', $response->json('data.sender_details.logo_url'));
        $this->assertDatabaseHas('account_settings', ['user_id' => $user->id, 'default_currency' => 'PHP']);
    }

    public function test_keeps_no_thousands_separator_instead_of_falling_back_to_the_locale(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->putJson('/api/v1/settings', $this->payload(['formatting' => ['locale' => 'en-US', 'thousands_separator' => 'none']]))
            ->assertOk()
            ->assertJsonPath('data.formatting.thousands_separator', 'none');
    }

    public function test_rejects_another_users_logo_with_422(): void
    {
        $logo = Asset::factory()->create();
        Sanctum::actingAs(User::factory()->create());

        $this->putJson('/api/v1/settings', $this->payload(['sender_details' => ['logo_asset_id' => $logo->id]]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sender_details.logo_asset_id']);
    }

    public function test_rejects_an_unknown_date_format_with_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->putJson('/api/v1/settings', $this->payload(['formatting' => ['date_format' => 'Y-m-d H:i']]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['formatting.date_format']);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'default_currency' => 'USD',
            'default_decimal_places' => 2,
            'default_tax_mode' => 'exclusive',
            'default_tax_rate' => '0',
            'payment_terms_days' => 30,
            'formatting' => ['locale' => 'en-US'],
            'sender_details' => null,
            'duplicate_invoice_date' => 'today',
            'duplicate_due_date' => 'recalculate',
            ...$overrides,
        ];
    }
}
