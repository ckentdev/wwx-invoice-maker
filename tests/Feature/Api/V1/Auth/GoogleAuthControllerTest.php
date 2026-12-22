<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleAuthControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.google.client_id' => 'google-client-id',
            'services.google.client_secret' => 'google-client-secret',
            'services.google.redirect' => 'http://localhost:8000/api/v1/auth/google/callback',
            'invoices.frontend_url' => 'http://127.0.0.1:5174',
        ]);
    }

    public function test_status_reports_when_google_sign_in_is_configured(): void
    {
        $this->getJson('/api/v1/auth/google')
            ->assertOk()
            ->assertJson(['google' => true]);
    }

    public function test_status_reports_when_google_sign_in_is_not_configured(): void
    {
        config(['services.google.client_id' => null]);

        $this->getJson('/api/v1/auth/google')
            ->assertOk()
            ->assertJson(['google' => false]);
    }

    public function test_redirect_sends_the_browser_to_google_with_a_state_value(): void
    {
        $response = $this->get('/api/v1/auth/google/redirect');

        $response->assertRedirect();
        $location = $response->headers->get('Location');
        $this->assertNotNull($location);
        $this->assertStringStartsWith('https://accounts.google.com/o/oauth2/v2/auth?', $location);

        parse_str((string) parse_url($location, PHP_URL_QUERY), $query);
        $this->assertSame('google-client-id', $query['client_id']);
        $this->assertSame('http://localhost:8000/api/v1/auth/google/callback', $query['redirect_uri']);
        $this->assertTrue(Cache::get('google-oauth-state:'.$query['state']));
    }

    public function test_callback_creates_an_account_and_returns_a_one_time_code(): void
    {
        Http::preventStrayRequests();
        $this->fakeGoogleProfile();
        Cache::put('google-oauth-state:valid-state', true, now()->addMinutes(10));

        $response = $this->get('/api/v1/auth/google/callback?code=google-code&state=valid-state');

        $response->assertRedirect();
        $location = $response->headers->get('Location');
        $this->assertNotNull($location);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $query);
        $this->assertArrayHasKey('oauth_code', $query);
        $this->assertSame(64, strlen($query['oauth_code']));

        $user = User::sole();
        $this->assertSame('ada@example.com', $user->email);
        $this->assertSame('google-user-1', $user->google_id);
        $this->assertNull($user->password);
        $this->assertNotNull($user->email_verified_at);
    }

    public function test_callback_links_google_to_an_existing_password_account(): void
    {
        Http::preventStrayRequests();
        $this->fakeGoogleProfile();
        $user = User::factory()->create(['email' => 'ada@example.com', 'google_id' => null]);
        Cache::put('google-oauth-state:valid-state', true, now()->addMinutes(10));

        $this->get('/api/v1/auth/google/callback?code=google-code&state=valid-state')->assertRedirect();

        $this->assertSame('google-user-1', $user->fresh()->google_id);
        $this->assertSame(1, User::count());
    }

    public function test_callback_rejects_an_unknown_state_and_returns_to_the_app(): void
    {
        $response = $this->get('/api/v1/auth/google/callback?code=google-code&state=missing');

        $response->assertRedirect('http://127.0.0.1:5174?oauth_error=Google+sign-in+was+cancelled+or+expired.');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_callback_rejects_an_unverified_google_email(): void
    {
        Http::preventStrayRequests();
        $this->fakeGoogleProfile(['email_verified' => false]);
        Cache::put('google-oauth-state:valid-state', true, now()->addMinutes(10));

        $response = $this->get('/api/v1/auth/google/callback?code=google-code&state=valid-state');

        $response->assertRedirect('http://127.0.0.1:5174?oauth_error=Verify+your+Google+email+address%2C+then+try+again.');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_exchange_returns_a_token_for_a_valid_one_time_code(): void
    {
        $user = User::factory()->create(['google_id' => 'google-user-1', 'password' => null]);
        Cache::put('google-oauth-login:'.hash('sha256', str_repeat('a', 64)), $user->id, now()->addMinute());

        $response = $this->postJson('/api/v1/auth/google/exchange', [
            'code' => str_repeat('a', 64),
            'device_name' => 'web',
        ]);

        $response->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email']]);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_exchange_rejects_a_reused_or_unknown_code_with_422(): void
    {
        $this->postJson('/api/v1/auth/google/exchange', [
            'code' => str_repeat('b', 64),
            'device_name' => 'web',
        ])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Google sign-in expired. Try again.');
    }

    public function test_password_login_tells_a_google_only_account_to_use_google(): void
    {
        User::factory()->create(['email' => 'ada@example.com', 'password' => null, 'google_id' => 'google-user-1']);

        $this->postJson('/api/v1/auth/login', [
            'email' => 'ada@example.com',
            'password' => 'password',
            'device_name' => 'web',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email' => 'This account signs in with Google.']);
    }

    /**
     * @param  array<string, mixed>  $profile
     */
    private function fakeGoogleProfile(array $profile = []): void
    {
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'google-access-token']),
            'https://openidconnect.googleapis.com/v1/userinfo' => Http::response([
                'sub' => 'google-user-1',
                'email' => 'ada@example.com',
                'name' => 'Ada Lovelace',
                'email_verified' => true,
                ...$profile,
            ]),
        ]);
    }
}
