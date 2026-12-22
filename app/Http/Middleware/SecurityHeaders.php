<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Defensive headers for every API response. API responses are never meant to be framed, except PDFs, which the
 * SPA shows in a preview frame, so those may be framed by the frontend origins only. Responses that set their
 * own Content-Security-Policy (uploaded images) keep it.
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $headers = $response->headers;

        $headers->set('X-Content-Type-Options', 'nosniff');
        $headers->set('Referrer-Policy', 'no-referrer');
        $headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

        if (! $headers->has('Content-Security-Policy')) {
            $isPdf = str_starts_with((string) $headers->get('Content-Type'), 'application/pdf');
            $headers->set('Content-Security-Policy', $isPdf
                ? "frame-ancestors 'self' ".implode(' ', config('cors.allowed_origins'))
                : "default-src 'none'; frame-ancestors 'none'");
        }

        return $response;
    }
}
