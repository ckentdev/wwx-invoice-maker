<?php

namespace Tests\Feature\Api\V1;

use App\Models\Invoice;
use App\Models\InvoiceTemplate;
use App\Models\User;
use App\Support\Layout\LayoutSpec;
use App\Support\Layout\TemplateLibrary;
use Database\Seeders\SystemTemplateSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceTemplateControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(SystemTemplateSeeder::class);
    }

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/templates')->assertUnauthorized();
    }

    public function test_lists_the_built_in_templates_first_then_only_the_users_own(): void
    {
        $user = $this->signIn();
        InvoiceTemplate::factory()->for($user)->create(['name' => 'My layout', 'layout_config' => LayoutSpec::defaultLayout()]);
        InvoiceTemplate::factory()->create(['name' => 'Someone else', 'layout_config' => LayoutSpec::defaultLayout()]);

        $this->getJson('/api/v1/templates')
            ->assertOk()
            ->assertJsonPath('data.*.name', ['Minimal Professional', 'Modern Business', 'Corporate', 'Elegant', 'Compact', 'Creative', 'Receipt', 'My layout'])
            ->assertJsonPath('data.0.is_system', true)
            ->assertJsonPath('data.7.is_system', false);
    }

    public function test_saves_the_current_design_as_a_template(): void
    {
        $user = $this->signIn();
        $layout = LayoutSpec::defaultLayout();
        $layout['theme']['accentColor'] = '#0F766E';

        $this->postJson('/api/v1/templates', ['name' => 'Teal studio', 'description' => 'For design clients', 'layout_config' => $layout])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Teal studio')
            ->assertJsonPath('data.is_system', false);

        $template = InvoiceTemplate::where('name', 'Teal studio')->sole();
        $this->assertTrue($template->user->is($user));
        $this->assertEquals($layout, $template->layout_config);
    }

    public function test_rejects_an_invalid_layout_and_a_duplicate_name_with_422(): void
    {
        $user = $this->signIn();
        InvoiceTemplate::factory()->for($user)->create(['name' => 'Taken']);
        $layout = LayoutSpec::defaultLayout();
        $layout['header']['elements'][0]['x'] = 500;

        $this->postJson('/api/v1/templates', ['name' => 'Taken', 'layout_config' => $layout])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name' => 'You already have a template with this name.', 'layout_config.header.elements.0.x']);
    }

    public function test_renames_a_custom_template(): void
    {
        $user = $this->signIn();
        $template = InvoiceTemplate::factory()->for($user)->create(['name' => 'Old']);

        $this->patchJson("/api/v1/templates/{$template->id}", ['name' => 'New name'])->assertOk()->assertJsonPath('data.name', 'New name');
    }

    public function test_built_in_templates_cannot_be_changed_or_deleted(): void
    {
        $this->signIn();
        $builtIn = InvoiceTemplate::where('system_key', 'corporate')->sole();

        $this->patchJson("/api/v1/templates/{$builtIn->id}", ['name' => 'Hijacked'])
            ->assertForbidden()
            ->assertJsonPath('message', 'Built-in templates cannot be changed. Duplicate it to customize.');
        $this->deleteJson("/api/v1/templates/{$builtIn->id}")->assertForbidden();

        $this->assertDatabaseHas('invoice_templates', ['id' => $builtIn->id, 'name' => 'Corporate']);
    }

    public function test_another_users_template_answers_404(): void
    {
        $other = InvoiceTemplate::factory()->create();
        $this->signIn();

        $this->getJson("/api/v1/templates/{$other->id}")->assertNotFound();
        $this->patchJson("/api/v1/templates/{$other->id}", ['name' => 'Mine now'])->assertNotFound();
        $this->deleteJson("/api/v1/templates/{$other->id}")->assertNotFound();
        $this->postJson("/api/v1/templates/{$other->id}/duplicate")->assertNotFound();
    }

    public function test_deleting_a_template_keeps_the_design_of_invoices_made_from_it(): void
    {
        $user = $this->signIn();
        $template = InvoiceTemplate::factory()->for($user)->create(['layout_config' => LayoutSpec::defaultLayout()]);
        $invoice = Invoice::factory()->for($user)->create(['template_id' => $template->id, 'layout_config' => $template->layout_config]);

        $this->deleteJson("/api/v1/templates/{$template->id}")->assertNoContent();

        $this->assertModelMissing($template);
        $this->assertNull($invoice->fresh()->template_id);
        $this->assertEquals(LayoutSpec::defaultLayout(), $invoice->fresh()->layout_config);
    }

    public function test_duplicating_a_built_in_makes_an_editable_copy_that_can_be_restored(): void
    {
        $user = $this->signIn();
        $builtIn = InvoiceTemplate::where('system_key', 'elegant')->sole();

        $copyId = $this->postJson("/api/v1/templates/{$builtIn->id}/duplicate")
            ->assertCreated()
            ->assertJsonPath('data.name', 'Elegant (copy)')
            ->assertJsonPath('data.based_on', 'elegant')
            ->json('data.id');
        $this->postJson("/api/v1/templates/{$builtIn->id}/duplicate")->assertJsonPath('data.name', 'Elegant (copy) 2');

        $changed = $builtIn->layout_config;
        $changed['theme']['accentColor'] = '#000000';
        $this->patchJson("/api/v1/templates/{$copyId}", ['layout_config' => $changed])->assertOk();

        $this->postJson("/api/v1/templates/{$copyId}/restore")
            ->assertOk()
            ->assertJsonPath('data.layout_config.theme.accentColor', app(TemplateLibrary::class)->layout('elegant')['theme']['accentColor']);
        $this->assertTrue(InvoiceTemplate::findOrFail($copyId)->user->is($user));
    }

    public function test_each_account_customizes_its_own_copy_of_a_built_in_independently(): void
    {
        $builtIn = InvoiceTemplate::where('system_key', 'corporate')->sole();
        $original = $builtIn->layout_config;

        $alice = User::factory()->create();
        Sanctum::actingAs($alice);
        $aliceCopy = $this->postJson("/api/v1/templates/{$builtIn->id}/duplicate")->assertCreated()->json('data.id');
        $changed = $original;
        $changed['theme']['accentColor'] = '#112233';
        $this->patchJson("/api/v1/templates/{$aliceCopy}", ['name' => 'Alice style', 'description' => 'Mine', 'layout_config' => $changed])
            ->assertOk()
            ->assertJsonPath('data.name', 'Alice style')
            ->assertJsonPath('data.layout_config.theme.accentColor', '#112233')
            ->assertJsonPath('data.based_on', 'corporate');

        $bob = User::factory()->create();
        Sanctum::actingAs($bob);
        $bobCopy = $this->postJson("/api/v1/templates/{$builtIn->id}/duplicate")->assertCreated()->json('data.id');
        $this->assertNotSame($aliceCopy, $bobCopy);

        // Bob's copy has the built-in design, not Alice's; he cannot see or change hers; the built-in is untouched.
        $this->getJson("/api/v1/templates/{$bobCopy}")->assertJsonPath('data.layout_config.theme.accentColor', $original['theme']['accentColor']);
        $this->getJson("/api/v1/templates/{$aliceCopy}")->assertNotFound();
        $this->patchJson("/api/v1/templates/{$aliceCopy}", ['name' => 'Hijacked'])->assertNotFound();
        $this->getJson('/api/v1/templates')->assertJsonMissing(['name' => 'Alice style']);
        $this->assertSame($original, InvoiceTemplate::findOrFail($builtIn->id)->layout_config);
        $this->assertSame('Alice style', InvoiceTemplate::findOrFail($aliceCopy)->name);
    }

    public function test_a_template_not_based_on_a_built_in_cannot_be_restored(): void
    {
        $user = $this->signIn();
        $template = InvoiceTemplate::factory()->for($user)->create();

        $this->postJson("/api/v1/templates/{$template->id}/restore")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['template']);
    }

    public function test_applying_a_template_to_an_invoice_replaces_the_design_and_keeps_the_content(): void
    {
        $user = $this->signIn();
        $template = InvoiceTemplate::where('system_key', 'modern-business')->sole();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1', 'notes' => 'Keep me', 'recipient_details' => ['name' => 'Ada']]);

        $this->putJson("/api/v1/invoices/{$invoice->id}", [
            'invoice_number' => 'INV-1',
            'lock_version' => 1,
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio'],
            'recipient_details' => ['name' => 'Ada'],
            'notes' => 'Keep me',
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_price' => 10]],
            'layout_config' => $template->layout_config,
            'template_id' => $template->id,
        ])->assertOk();

        $invoice->refresh();
        $this->assertSame($template->id, $invoice->template_id);
        $this->assertEquals($template->layout_config, $invoice->layout_config);
        $this->assertSame('Keep me', $invoice->notes);
        $this->assertSame('Ada', $invoice->recipient_details['name']);
    }

    public function test_an_invoice_cannot_reference_another_users_template(): void
    {
        $user = $this->signIn();
        $foreign = InvoiceTemplate::factory()->create();

        $this->postJson('/api/v1/invoices', [
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio'],
            'recipient_details' => ['name' => 'Ada'],
            'items' => [],
            'template_id' => $foreign->id,
        ])->assertUnprocessable()->assertJsonValidationErrors(['template_id']);

        $this->assertDatabaseMissing('invoices', ['user_id' => $user->id]);
    }

    public function test_new_invoice_defaults_can_start_from_a_template(): void
    {
        $this->signIn();
        $template = InvoiceTemplate::where('system_key', 'compact')->sole();

        $this->getJson("/api/v1/invoices/defaults?template_id={$template->id}")
            ->assertOk()
            ->assertJsonPath('data.template_id', $template->id)
            ->assertJsonPath('data.layout_config.theme.baseSize', 8.5);
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }
}
