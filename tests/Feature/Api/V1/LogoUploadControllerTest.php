<?php

namespace Tests\Feature\Api\V1;

use App\Models\Asset;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LogoUploadControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
    }

    public function test_returns_401_without_a_token(): void
    {
        $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('logo.png')])->assertUnauthorized();
    }

    public function test_stores_a_png_re_encoded_on_the_private_disk(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('logo.png', 300, 120)]);

        $response->assertCreated()
            ->assertJsonPath('data.kind', 'logo')
            ->assertJsonPath('data.mime_type', 'image/png')
            ->assertJsonPath('data.width', 300)
            ->assertJsonPath('data.height', 120);

        $asset = Asset::sole();
        $this->assertTrue($asset->user->is($user));
        Storage::disk('local')->assertExists($asset->path);
        $this->assertStringStartsWith("\x89PNG", Storage::disk('local')->get($asset->path));
    }

    public function test_scales_down_an_image_larger_than_the_maximum(): void
    {
        config(['invoices.logo_max_dimension' => 500]);
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('wide.jpg', 1000, 400)])
            ->assertCreated()
            ->assertJsonPath('data.width', 500)
            ->assertJsonPath('data.height', 200);
    }

    public function test_strips_scripts_and_remote_references_from_an_svg(): void
    {
        Sanctum::actingAs(User::factory()->create());
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)">'
            .'<script>alert("x")</script>'
            .'<image href="https://evil.test/track.png" width="1" height="1"/>'
            .'<rect width="10" height="10" fill="#4F46E5"/></svg>';

        $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->createWithContent('logo.svg', $svg)])
            ->assertCreated()
            ->assertJsonPath('data.mime_type', 'image/svg+xml');

        $stored = Storage::disk('local')->get(Asset::sole()->path);
        $this->assertStringContainsString('<rect', $stored);
        $this->assertStringNotContainsString('<script', $stored);
        $this->assertStringNotContainsString('onload', $stored);
        $this->assertStringNotContainsString('evil.test', $stored);
    }

    public function test_rejects_a_file_that_is_not_an_image_with_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->createWithContent('logo.png', '<?php echo "hi";')])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['logo']);

        $this->assertDatabaseCount('assets', 0);
    }

    public function test_rejects_a_file_over_2_mb_with_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('logo.png')->size(3000)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['logo' => 'The logo must be 2 MB or smaller.']);
    }

    public function test_the_signed_url_serves_the_file_with_protective_headers(): void
    {
        Sanctum::actingAs(User::factory()->create());
        $url = $this->postJson('/api/v1/uploads/logo', ['logo' => UploadedFile::fake()->image('logo.png', 40, 40)])->json('data.url');

        $this->get($url)
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }

    public function test_the_file_url_returns_403_without_a_valid_signature(): void
    {
        $asset = Asset::factory()->create();

        $this->get("/api/v1/assets/{$asset->id}/file")->assertForbidden();
        $this->get("/api/v1/assets/{$asset->id}/file?expires=9999999999&signature=forged")->assertForbidden();
    }

    public function test_the_file_url_returns_403_once_expired(): void
    {
        $asset = Asset::factory()->create();
        $url = URL::temporarySignedRoute('v1.assets.file', now()->addMinute(), ['asset' => $asset->id], absolute: false);

        $this->travel(2)->minutes();

        $this->get($url)->assertForbidden();
    }
}
