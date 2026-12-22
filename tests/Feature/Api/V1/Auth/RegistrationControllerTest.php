<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class RegistrationControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_valid_payload_creates_account_and_returns_201_with_a_working_token(): void
    {
        $response = $this->postJson('/api/v1/auth/register', $this->payload());

        $response->assertCreated()
            ->assertJsonPath('user.name', 'Ada Lovelace')
            ->assertJsonPath('user.email', 'ada@example.com')
            ->assertJsonPath('user.theme', ['brand' => 'violet', 'custom_color' => null, 'mode' => 'system']);

        $user = User::sole();
        $this->assertTrue(Hash::check('correct-horse-battery', $user->password));

        $this->withToken($response->json('token'))
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('data.id', $user->id);
    }

    public function test_stores_the_email_in_lowercase(): void
    {
        $this->postJson('/api/v1/auth/register', $this->payload(['email' => '  Ada@Example.COM ']))->assertCreated();

        $this->assertDatabaseHas('users', ['email' => 'ada@example.com']);
    }

    public function test_rejects_an_email_that_is_already_registered_with_422(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);

        $this->postJson('/api/v1/auth/register', $this->payload(['email' => 'ADA@example.com']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email' => 'The email has already been taken.']);
    }

    public function test_rejects_a_password_confirmation_that_does_not_match_with_422(): void
    {
        $this->postJson('/api/v1/auth/register', $this->payload(['password_confirmation' => 'something-else']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['password' => 'The password field confirmation does not match.']);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_rejects_a_password_shorter_than_8_characters_with_422(): void
    {
        $this->postJson('/api/v1/auth/register', $this->payload(['password' => 'short', 'password_confirmation' => 'short']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['password' => 'The password field must be at least 8 characters.']);
    }

    public function test_empty_payload_returns_422_for_every_required_field(): void
    {
        $this->postJson('/api/v1/auth/register', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'email', 'password', 'device_name']);
    }

    public function test_ignores_theme_fields_sent_at_sign_up(): void
    {
        $this->postJson('/api/v1/auth/register', $this->payload(['theme_brand' => 'rose', 'theme_mode' => 'dark']))->assertCreated();

        $this->assertDatabaseHas('users', ['email' => 'ada@example.com', 'theme_brand' => 'violet', 'theme_mode' => 'system']);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'correct-horse-battery',
            'password_confirmation' => 'correct-horse-battery',
            'device_name' => 'web',
            ...$overrides,
        ];
    }
}
