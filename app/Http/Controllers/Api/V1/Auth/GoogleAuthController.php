<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\GoogleExchangeRequest;
use App\Http\Resources\UserResource;
use App\Services\Auth\GoogleOAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use RuntimeException;

class GoogleAuthController extends Controller
{
    public function __construct(private GoogleOAuth $google) {}

    /**
     * Whether Google sign-in is configured on this server.
     */
    public function show(): JsonResponse
    {
        return response()->json([
            'google' => $this->google->configured(),
        ]);
    }

    /**
     * Send the browser to Google's consent screen.
     */
    public function redirect(): RedirectResponse
    {
        if (! $this->google->configured()) {
            return redirect()->away($this->google->frontendUrl([
                'oauth_error' => 'Google sign-in is not configured.',
            ]));
        }

        return redirect()->away($this->google->authorizationUrl());
    }

    /**
     * Finish Google sign-in and send the browser back to the SPA with a one-time code.
     */
    public function callback(Request $request): RedirectResponse
    {
        if ($request->filled('error') || ! $this->google->consumeState($request->string('state')->toString())) {
            return redirect()->away($this->google->frontendUrl([
                'oauth_error' => 'Google sign-in was cancelled or expired.',
            ]));
        }

        try {
            $profile = $this->google->profileFromCode($request->string('code')->toString());
            $user = $this->google->findOrCreateUser($profile);
        } catch (RuntimeException $exception) {
            return redirect()->away($this->google->frontendUrl([
                'oauth_error' => $exception->getMessage(),
            ]));
        }

        return redirect()->away($this->google->frontendUrl([
            'oauth_code' => $this->google->issueLoginCode($user),
        ]));
    }

    /**
     * Exchange a one-time Google login code for an API token.
     */
    public function exchange(GoogleExchangeRequest $request): JsonResponse
    {
        $user = $this->google->consumeLoginCode($request->string('code')->toString());

        if (! $user) {
            return response()->json([
                'message' => 'Google sign-in expired. Try again.',
            ], 422);
        }

        return response()->json([
            'token' => $user->createToken($request->string('device_name')->toString())->plainTextToken,
            'user' => UserResource::make($user)->resolve($request),
        ]);
    }
}
