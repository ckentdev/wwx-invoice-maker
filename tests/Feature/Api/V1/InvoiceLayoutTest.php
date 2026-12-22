<?php

namespace Tests\Feature\Api\V1;

use App\Models\Invoice;
use App\Models\User;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceLayoutTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_new_invoice_starts_with_the_default_layout(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $response = $this->postJson('/api/v1/invoices', $this->payload())->assertCreated();

        $this->assertEquals(LayoutSpec::defaultLayout(), $response->json('data.layout_config'));
    }

    public function test_the_invoice_defaults_include_the_default_layout(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/invoices/defaults')->assertJsonPath('data.layout_config.version', 1);
    }

    public function test_saves_a_customized_layout_and_returns_it_unchanged(): void
    {
        $user = User::factory()->create();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1']);
        Sanctum::actingAs($user);
        $layout = LayoutSpec::defaultLayout();
        $layout['header']['elements'][0] = [...$layout['header']['elements'][0], 'x' => 67.5, 'y' => 2, 'w' => 45, 'h' => 18];
        $layout['header']['elements'][] = ['id' => 'tagline', 'type' => 'custom_text', 'x' => 0, 'y' => 66, 'w' => 80, 'h' => 6, 'visible' => true, 'style' => ['fontWeight' => 600], 'props' => ['text' => 'Thank you!']];
        $layout['body']['blocks'] = array_reverse($layout['body']['blocks']);
        $layout['page']['size'] = 'Letter';

        $response = $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'INV-1', 'lock_version' => 1, 'layout_config' => $layout]))->assertOk();

        // MySQL's JSON type may reorder object keys; values and list order must survive unchanged.
        $this->assertEquals($layout, $response->json('data.layout_config'));
        $this->assertEquals($layout, $invoice->fresh()->layout_config);
        $this->assertSame(array_column($layout['body']['blocks'], 'id'), array_column($invoice->fresh()->layout_config['body']['blocks'], 'id'));
    }

    public function test_rejects_an_element_outside_the_page_with_422_at_its_path(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $layout = LayoutSpec::defaultLayout();
        $layout['header']['elements'][0]['x'] = 170;

        $this->postJson('/api/v1/invoices', $this->payload(['layout_config' => $layout]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['layout_config.header.elements.0.x' => '“Logo” extends past the right margin.']);
    }

    public function test_sending_null_resets_the_design_to_the_default_layout(): void
    {
        $user = User::factory()->create();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1', 'layout_config' => ['version' => 1]]);
        Sanctum::actingAs($user);

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'INV-1', 'lock_version' => 1, 'layout_config' => null]))
            ->assertOk();

        $this->assertEquals(LayoutSpec::defaultLayout(), $invoice->fresh()->layout_config);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace'],
            'items' => [['description' => 'Consulting', 'quantity' => 1, 'unit_price' => '100']],
            ...$overrides,
        ];
    }
}
