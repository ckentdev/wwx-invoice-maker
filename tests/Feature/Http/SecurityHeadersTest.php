<?php

namespace Tests\Feature\Http;

use App\Contracts\PdfRenderer;
use App\Models\Invoice;
use App\Models\User;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FakePdfRenderer;
use Tests\TestCase;

class SecurityHeadersTest extends TestCase
{
    use RefreshDatabase;

    public function test_json_responses_carry_defensive_headers_and_cannot_be_framed(): void
    {
        $this->getJson('/api/v1/me')
            ->assertUnauthorized()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }

    public function test_pdfs_may_be_framed_by_the_frontend_only(): void
    {
        config(['cors.allowed_origins' => ['https://app.example.test']]);
        $this->app->instance(PdfRenderer::class, new FakePdfRenderer);
        $user = User::factory()->create();
        $invoice = Invoice::factory()->for($user)->create(['layout_config' => LayoutSpec::defaultLayout()]);
        Sanctum::actingAs($user);

        $this->get("/api/v1/invoices/{$invoice->id}/pdf")
            ->assertOk()
            ->assertHeader('Content-Security-Policy', "frame-ancestors 'self' https://app.example.test");
    }

    public function test_uploaded_images_keep_their_own_sandboxing_policy(): void
    {
        Storage::fake('local');
        Sanctum::actingAs(User::factory()->create());
        $url = $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('logo.png', 20, 20)])->json('data.url');

        $this->get($url)->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }

    public function test_cors_allows_only_the_configured_frontend_origins(): void
    {
        config(['cors.allowed_origins' => ['https://app.example.test']]);

        $this->call('OPTIONS', '/api/v1/invoices', server: ['HTTP_ORIGIN' => 'https://app.example.test', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET'])
            ->assertHeader('Access-Control-Allow-Origin', 'https://app.example.test');

        // With a single allowed origin the header always names it, so a browser on any other site is refused.
        $response = $this->call('OPTIONS', '/api/v1/invoices', server: ['HTTP_ORIGIN' => 'https://evil.example.test', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET']);
        $this->assertNotSame('https://evil.example.test', $response->headers->get('Access-Control-Allow-Origin'));
        $this->assertNotSame('*', $response->headers->get('Access-Control-Allow-Origin'));
    }
}
