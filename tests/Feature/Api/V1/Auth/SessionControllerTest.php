<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SessionControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_valid_credentials_return_a_token_and_the_profile(): void
    {
        $user = User::factory()->create(['email' => 'ada@example.com']);

        $response = $this->postJson('/api/v1/auth/login', ['email' => 'Ada@Example.com', 'password' => 'password', 'device_name' => 'web']);

        $response->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email', 'theme' => ['brand', 'custom_color', 'mode']]]);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_wrong_password_returns_422_without_a_token(): void
    {
        $user = User::factory()->create(['email' => 'ada@example.com']);

        $this->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'wrong-password', 'device_name' => 'web'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email' => 'These credentials do not match our records.'])
            ->assertJsonMissingPath('token');
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_unknown_email_returns_the_same_422_as_a_wrong_password(): void
    {
        $this->postJson('/api/v1/auth/login', ['email' => 'nobody@example.com', 'password' => 'password', 'device_name' => 'web'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email' => 'These credentials do not match our records.']);
    }

    public function test_returns_429_after_five_attempts_in_a_minute(): void
    {
        User::factory()->create(['email' => 'ada@example.com']);
        $attempt = ['email' => 'ada@example.com', 'password' => 'wrong-password', 'device_name' => 'web'];

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', $attempt)->assertUnprocessable();
        }

        $this->postJson('/api/v1/auth/login', $attempt)->assertTooManyRequests();
    }

    public function test_logout_revokes_the_token_used_for_the_request(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('web')->plainTextToken;
        $otherDevice = $user->createToken('phone')->plainTextToken;

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertNoContent();

        $this->assertSame(['phone'], $user->tokens()->pluck('name')->all());
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->withToken($otherDevice)->getJson('/api/v1/me')->assertOk();
    }

    public function test_logout_returns_401_without_a_token(): void
    {
        $this->postJson('/api/v1/auth/logout')->assertUnauthorized();
    }
}
