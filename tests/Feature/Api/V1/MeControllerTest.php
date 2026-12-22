<?php

namespace Tests\Feature\Api\V1;

use App\Enums\ThemeBrand;
use App\Enums\ThemeMode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MeControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_returns_401_for_an_expired_token(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('web')->plainTextToken;

        $this->travel(config('sanctum.expiration') + 1)->minutes();

        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_returns_the_signed_in_profile_without_secrets(): void
    {
        $user = User::factory()->create([
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'theme_brand' => ThemeBrand::Custom,
            'theme_custom_color' => '#4F46E5',
            'theme_mode' => ThemeMode::Dark,
        ]);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/me')
            ->assertOk()
            ->assertExactJson(['data' => [
                'id' => $user->id,
                'name' => 'Ada Lovelace',
                'email' => 'ada@example.com',
                'theme' => ['brand' => 'custom', 'custom_color' => '#4F46E5', 'mode' => 'dark'],
            ]]);
    }
}
