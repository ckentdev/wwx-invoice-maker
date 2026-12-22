<?php

namespace Tests\Feature\Api\V1;

use App\Enums\ThemeBrand;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AppearanceControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->patchJson('/api/v1/me/appearance', ['brand' => 'teal', 'mode' => 'dark'])->assertUnauthorized();
    }

    public function test_saves_a_preset_brand_and_mode(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/me/appearance', ['brand' => 'teal', 'mode' => 'dark'])
            ->assertOk()
            ->assertJsonPath('data.theme', ['brand' => 'teal', 'custom_color' => null, 'mode' => 'dark']);

        $this->assertDatabaseHas('users', ['id' => $user->id, 'theme_brand' => 'teal', 'theme_mode' => 'dark']);
    }

    public function test_saves_a_custom_color_in_uppercase(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/me/appearance', ['brand' => 'custom', 'custom_color' => '#4f46e5', 'mode' => 'light'])->assertOk();

        $this->assertDatabaseHas('users', ['id' => $user->id, 'theme_brand' => 'custom', 'theme_custom_color' => '#4F46E5']);
    }

    public function test_clears_the_custom_color_when_a_preset_is_chosen(): void
    {
        $user = User::factory()->create(['theme_brand' => ThemeBrand::Custom, 'theme_custom_color' => '#4F46E5']);
        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/me/appearance', ['brand' => 'rose', 'custom_color' => '#4F46E5', 'mode' => 'system'])->assertOk();

        $this->assertDatabaseHas('users', ['id' => $user->id, 'theme_brand' => 'rose', 'theme_custom_color' => null]);
    }

    public function test_custom_brand_without_a_color_returns_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->patchJson('/api/v1/me/appearance', ['brand' => 'custom', 'mode' => 'light'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['custom_color' => 'Pick a custom color.']);
    }

    /**
     * @return array<string, array{array<string, mixed>, string}>
     */
    public static function invalidPayloads(): array
    {
        return [
            'unknown brand' => [['brand' => 'neon', 'mode' => 'light'], 'brand'],
            'unknown mode' => [['brand' => 'teal', 'mode' => 'sepia'], 'mode'],
            'short hex color' => [['brand' => 'custom', 'custom_color' => '#fff', 'mode' => 'light'], 'custom_color'],
            'css injection as color' => [['brand' => 'custom', 'custom_color' => 'red;}', 'mode' => 'light'], 'custom_color'],
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    #[DataProvider('invalidPayloads')]
    public function test_rejects_invalid_values_with_422(array $payload, string $field): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/me/appearance', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors([$field]);

        $this->assertDatabaseHas('users', ['id' => $user->id, 'theme_brand' => 'violet', 'theme_mode' => 'system']);
    }
}
