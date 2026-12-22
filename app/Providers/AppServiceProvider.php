<?php

namespace App\Providers;

use App\Contracts\PdfRenderer;
use App\Services\Pdf\ChromePdfRenderer;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\DevCommands;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(PdfRenderer::class, ChromePdfRenderer::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureRateLimiting();

        // `php artisan dev` also runs the scheduler, which recurring invoices and scheduled emails need.
        DevCommands::artisan('schedule:work', 'scheduler');
    }

    /**
     * Sign-in attempts are limited per email and address; sign-ups per address; uploads, PDF exports and emails
     * per user.
     */
    private function configureRateLimiting(): void
    {
        RateLimiter::for('pdf', fn (Request $request) => Limit::perMinute(20)->by((string) $request->user()?->id ?: $request->ip()));

        RateLimiter::for('uploads', fn (Request $request) => Limit::perMinute(20)->by((string) $request->user()?->id ?: $request->ip()));

        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(5)->by(
            Str::transliterate(Str::lower($request->string('email')->toString()).'|'.$request->ip())
        ));

        RateLimiter::for('register', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));

        RateLimiter::for('google-auth', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));

        RateLimiter::for('email-send', fn (Request $request) => Limit::perMinute(20)->by((string) $request->user()?->id ?: $request->ip()));

        RateLimiter::for('email-test', fn (Request $request) => Limit::perMinute(5)->by((string) $request->user()?->id ?: $request->ip()));
    }
}
