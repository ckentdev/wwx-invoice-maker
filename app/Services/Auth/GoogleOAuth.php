<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

class GoogleOAuth
{
    private const STATE_TTL_MINUTES = 10;

    private const LOGIN_CODE_TTL_SECONDS = 60;

    public function configured(): bool
    {
        return filled($this->clientId()) && filled($this->clientSecret()) && filled($this->redirectUri());
    }

    public function authorizationUrl(): string
    {
        $state = Str::random(40);
        Cache::put($this->stateKey($state), true, now()->addMinutes(self::STATE_TTL_MINUTES));

        return 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
            'client_id' => $this->clientId(),
            'redirect_uri' => $this->redirectUri(),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'prompt' => 'select_account',
        ]);
    }

    public function consumeState(?string $state): bool
    {
        if (! filled($state)) {
            return false;
        }

        return Cache::pull($this->stateKey($state)) === true;
    }

    /**
     * @return array{id: string, email: string, name: string, email_verified: bool}
     */
    public function profileFromCode(string $code): array
    {
        try {
            $token = Http::asForm()
                ->connectTimeout(3)
                ->timeout(10)
                ->post('https://oauth2.googleapis.com/token', [
                    'code' => $code,
                    'client_id' => $this->clientId(),
                    'client_secret' => $this->clientSecret(),
                    'redirect_uri' => $this->redirectUri(),
                    'grant_type' => 'authorization_code',
                ])
                ->throw()
                ->json();

            $profile = Http::withToken((string) ($token['access_token'] ?? ''))
                ->connectTimeout(3)
                ->timeout(10)
                ->get('https://openidconnect.googleapis.com/v1/userinfo')
                ->throw()
                ->json();
        } catch (RequestException) {
            throw new RuntimeException('Google sign-in could not be completed.');
        }

        $id = (string) ($profile['sub'] ?? '');
        $email = Str::lower((string) ($profile['email'] ?? ''));
        $name = trim((string) ($profile['name'] ?? ''));

        if ($id === '' || $email === '') {
            throw new RuntimeException('Google did not return an email address.');
        }

        return [
            'id' => $id,
            'email' => $email,
            'name' => $name !== '' ? $name : Str::before($email, '@'),
            'email_verified' => (bool) ($profile['email_verified'] ?? false),
        ];
    }

    /**
     * @param  array{id: string, email: string, name: string, email_verified: bool}  $profile
     */
    public function findOrCreateUser(array $profile): User
    {
        if (! $profile['email_verified']) {
            throw new RuntimeException('Verify your Google email address, then try again.');
        }

        $byGoogle = User::query()->where('google_id', $profile['id'])->first();
        if ($byGoogle) {
            return $byGoogle;
        }

        $byEmail = User::query()->where('email', $profile['email'])->first();
        if ($byEmail) {
            if (filled($byEmail->google_id) && $byEmail->google_id !== $profile['id']) {
                throw new RuntimeException('This email is already linked to another Google account.');
            }

            $byEmail->forceFill([
                'google_id' => $profile['id'],
                'email_verified_at' => $byEmail->email_verified_at ?? now(),
            ])->save();

            return $byEmail->refresh();
        }

        $user = new User;
        $user->forceFill([
            'name' => $profile['name'],
            'email' => $profile['email'],
            'google_id' => $profile['id'],
            'email_verified_at' => now(),
            'password' => null,
        ])->save();

        return $user->refresh();
    }

    public function issueLoginCode(User $user): string
    {
        $code = Str::random(64);
        Cache::put($this->loginKey($code), $user->id, now()->addSeconds(self::LOGIN_CODE_TTL_SECONDS));

        return $code;
    }

    public function consumeLoginCode(string $code): ?User
    {
        $userId = Cache::pull($this->loginKey($code));

        return is_numeric($userId) ? User::query()->find((int) $userId) : null;
    }

    public function frontendUrl(array $query = []): string
    {
        $base = rtrim(explode(',', (string) config('invoices.frontend_url'))[0], '/');

        return $query === [] ? $base : $base.'?'.http_build_query($query);
    }

    private function clientId(): string
    {
        return (string) config('services.google.client_id');
    }

    private function clientSecret(): string
    {
        return (string) config('services.google.client_secret');
    }

    private function redirectUri(): string
    {
        return (string) config('services.google.redirect');
    }

    private function stateKey(string $state): string
    {
        return 'google-oauth-state:'.$state;
    }

    private function loginKey(string $code): string
    {
        return 'google-oauth-login:'.hash('sha256', $code);
    }
}
