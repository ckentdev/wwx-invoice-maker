<?php

namespace Tests\Feature\Api\V1;

use App\Models\AccountSetting;
use App\Models\Asset;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_every_endpoint_returns_401_without_a_token(): void
    {
        $invoice = Invoice::factory()->create();

        $this->getJson('/api/v1/invoices')->assertUnauthorized();
        $this->postJson('/api/v1/invoices', [])->assertUnauthorized();
        $this->getJson("/api/v1/invoices/{$invoice->id}")->assertUnauthorized();
        $this->putJson("/api/v1/invoices/{$invoice->id}", [])->assertUnauthorized();
        $this->deleteJson("/api/v1/invoices/{$invoice->id}")->assertUnauthorized();
    }

    public function test_store_allocates_the_next_number_and_calculates_totals_on_the_server(): void
    {
        Carbon::setTestNow('2026-10-27');
        $user = $this->signIn();

        $response = $this->postJson('/api/v1/invoices', $this->payload([
            'items' => [
                ['description' => 'Design', 'quantity' => '3', 'unit_price' => '19.99', 'tax_rate' => '12'],
                ['description' => 'Hosting', 'quantity' => 1, 'unit_price' => 10],
            ],
            'grand_total' => '1.00',
            'subtotal' => '1.00',
        ]));

        $response->assertCreated()
            ->assertJsonPath('data.invoice_number', 'INV-2026-0001')
            ->assertJsonPath('data.number_is_manual', false)
            ->assertJsonPath('data.subtotal', '69.9700')
            ->assertJsonPath('data.tax_total', '7.2000')
            ->assertJsonPath('data.grand_total', '77.1700')
            ->assertJsonPath('data.items.0.line_total', '59.9700')
            ->assertJsonPath('data.items.1.position', 1)
            ->assertJsonPath('data.lock_version', 1);

        $this->assertDatabaseHas('invoices', ['user_id' => $user->id, 'client_name' => 'Acme Corp', 'grand_total' => '77.1700']);
        $this->postJson('/api/v1/invoices', $this->payload())->assertJsonPath('data.invoice_number', 'INV-2026-0002');
    }

    public function test_store_accepts_explicit_nulls_for_optional_amounts_as_the_spa_sends_them(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload([
            'invoice_number' => null,
            'invoice_discount_type' => null,
            'invoice_discount_value' => null,
            'items' => [['item_code' => null, 'description' => 'Work', 'quantity' => '2', 'unit' => null, 'unit_price' => '5', 'discount_type' => null, 'discount_value' => null, 'tax_rate' => null]],
        ]))
            ->assertCreated()
            ->assertJsonPath('data.invoice_discount_value', '0.0000')
            ->assertJsonPath('data.items.0.tax_rate', '0.0000')
            ->assertJsonPath('data.grand_total', '10.0000');
    }

    public function test_store_keeps_a_manual_number_and_automatic_numbering_skips_it(): void
    {
        Carbon::setTestNow('2026-10-27');
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['invoice_number' => 'INV-2026-0001']))
            ->assertCreated()
            ->assertJsonPath('data.invoice_number', 'INV-2026-0001')
            ->assertJsonPath('data.number_is_manual', true);

        $this->postJson('/api/v1/invoices', $this->payload())->assertJsonPath('data.invoice_number', 'INV-2026-0002');
    }

    public function test_store_rejects_a_number_already_used_by_the_user_with_422(): void
    {
        $user = $this->signIn();
        Invoice::factory()->for($user)->create(['invoice_number' => 'A-100']);

        $this->postJson('/api/v1/invoices', $this->payload(['invoice_number' => 'A-100']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice_number' => 'This invoice number is already used by another invoice.']);
    }

    public function test_store_allows_a_number_another_user_already_uses(): void
    {
        Invoice::factory()->create(['invoice_number' => 'A-100']);
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['invoice_number' => 'A-100']))->assertCreated();
    }

    public function test_store_ignores_ownership_and_totals_in_the_payload(): void
    {
        $user = $this->signIn();
        $other = User::factory()->create();

        $this->postJson('/api/v1/invoices', $this->payload(['user_id' => $other->id, 'lock_version' => 9, 'number_is_manual' => true]))->assertCreated();

        $this->assertDatabaseHas('invoices', ['user_id' => $user->id, 'lock_version' => 1, 'number_is_manual' => false]);
        $this->assertDatabaseMissing('invoices', ['user_id' => $other->id]);
    }

    public function test_store_copies_formatting_from_account_settings_when_none_is_sent(): void
    {
        $user = $this->signIn();
        AccountSetting::factory()->for($user)->create(['formatting' => ['locale' => 'de-DE', 'date_format' => 'dot_numeric']]);

        $this->postJson('/api/v1/invoices', $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.formatting.locale', 'de-DE')
            ->assertJsonPath('data.formatting.date_format', 'dot_numeric');
    }

    public function test_store_with_an_empty_payload_returns_422_for_required_fields(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice_date', 'currency', 'decimal_places', 'tax_mode', 'sender_details', 'recipient_details', 'items']);
    }

    public function test_store_rejects_a_percentage_discount_above_100_with_422(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload([
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_price' => 10, 'discount_type' => 'percent', 'discount_value' => 150]],
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['items.0.discount_value' => 'A percentage discount cannot be more than 100%.']);
    }

    public function test_store_rejects_a_due_date_before_the_invoice_date_with_422(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['invoice_date' => '2026-10-27', 'due_date' => '2026-10-01']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['due_date' => 'The due date cannot be before the invoice date.']);
    }

    public function test_store_rejects_an_unsupported_currency_and_too_many_decimals(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload([
            'currency' => 'XYZ',
            'items' => [['description' => 'Work', 'quantity' => '1.12345', 'unit_price' => 10]],
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['currency', 'items.0.quantity']);
    }

    public function test_store_rejects_unknown_keys_in_contact_details(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['recipient_details' => ['name' => 'Ada', 'onclick' => 'alert(1)']]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['recipient_details']);
    }

    public function test_store_rejects_another_users_logo(): void
    {
        $asset = Asset::factory()->create();
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['sender_details' => ['name' => 'Studio', 'logo_asset_id' => $asset->id]]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sender_details.logo_asset_id' => 'Upload the logo again.']);
    }

    public function test_show_returns_the_invoice_with_items_in_order(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create();
        InvoiceItem::factory()->for($invoice)->create(['position' => 1, 'description' => 'Second']);
        InvoiceItem::factory()->for($invoice)->create(['position' => 0, 'description' => 'First']);

        $this->getJson("/api/v1/invoices/{$invoice->id}")
            ->assertOk()
            ->assertJsonPath('data.items.0.description', 'First')
            ->assertJsonPath('data.items.1.description', 'Second');
    }

    public function test_show_returns_404_for_another_users_invoice(): void
    {
        $invoice = Invoice::factory()->create();
        $this->signIn();

        $this->getJson("/api/v1/invoices/{$invoice->id}")->assertNotFound();
    }

    public function test_update_replaces_items_recalculates_and_bumps_the_lock_version(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1']);
        InvoiceItem::factory()->for($invoice)->count(3)->create();

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload([
            'invoice_number' => 'INV-1',
            'lock_version' => 1,
            'items' => [['description' => 'Only line', 'quantity' => 2, 'unit_price' => '5.50']],
        ]))
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.grand_total', '11.0000')
            ->assertJsonPath('data.lock_version', 2)
            ->assertJsonPath('data.number_is_manual', false);

        $this->assertSame(1, $invoice->items()->count());
    }

    public function test_update_with_a_stale_lock_version_returns_409_and_changes_nothing(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1', 'notes' => 'Original']);
        $invoice->forceFill(['lock_version' => 3])->save();

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'INV-1', 'lock_version' => 2, 'notes' => 'Overwrite']))
            ->assertConflict()
            ->assertJsonPath('message', 'This invoice was changed somewhere else. Reload it to see the latest version before saving again.');

        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'notes' => 'Original', 'lock_version' => 3]);
    }

    public function test_update_marks_a_changed_number_as_manual(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1']);

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'CUSTOM-7', 'lock_version' => 1]))
            ->assertOk()
            ->assertJsonPath('data.invoice_number', 'CUSTOM-7')
            ->assertJsonPath('data.number_is_manual', true);
    }

    public function test_update_rejects_a_number_used_by_another_of_the_users_invoices(): void
    {
        $user = $this->signIn();
        Invoice::factory()->for($user)->create(['invoice_number' => 'TAKEN']);
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1']);

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'TAKEN', 'lock_version' => 1]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice_number' => 'This invoice number is already used by another invoice.']);
    }

    public function test_update_returns_404_for_another_users_invoice(): void
    {
        $invoice = Invoice::factory()->create(['invoice_number' => 'INV-1', 'notes' => 'Private']);
        $this->signIn();

        $this->putJson("/api/v1/invoices/{$invoice->id}", $this->payload(['invoice_number' => 'INV-1', 'lock_version' => 1]))->assertNotFound();

        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'notes' => 'Private']);
    }

    public function test_destroy_soft_deletes_and_the_number_stays_reserved(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-9']);

        $this->deleteJson("/api/v1/invoices/{$invoice->id}")->assertNoContent();

        $this->assertSoftDeleted($invoice);
        $this->getJson("/api/v1/invoices/{$invoice->id}")->assertNotFound();
        $this->postJson('/api/v1/invoices', $this->payload(['invoice_number' => 'INV-9']))->assertJsonValidationErrors(['invoice_number']);
    }

    public function test_destroy_returns_404_for_another_users_invoice(): void
    {
        $invoice = Invoice::factory()->create();
        $this->signIn();

        $this->deleteJson("/api/v1/invoices/{$invoice->id}")->assertNotFound();

        $this->assertNotSoftDeleted($invoice);
    }

    public function test_index_lists_only_the_users_invoices_newest_update_first(): void
    {
        $user = $this->signIn();
        $older = Invoice::factory()->for($user)->create(['updated_at' => now()->subDay()]);
        $newer = Invoice::factory()->for($user)->create(['updated_at' => now()]);
        Invoice::factory()->create();

        $this->getJson('/api/v1/invoices')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $newer->id)
            ->assertJsonPath('data.1.id', $older->id)
            ->assertJsonPath('meta.total', 2);
    }

    public function test_index_searches_number_and_client_and_sorts_by_total(): void
    {
        $user = $this->signIn();
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-1', 'client_name' => 'Acme', 'grand_total' => '50']);
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2', 'client_name' => 'Acme Labs', 'grand_total' => '900']);
        Invoice::factory()->for($user)->create(['invoice_number' => 'ACME-3', 'client_name' => 'Globex', 'grand_total' => '10']);
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-4', 'client_name' => 'Initech', 'grand_total' => '1']);

        $this->getJson('/api/v1/invoices?q=acme&sort=-total')
            ->assertOk()
            ->assertJsonPath('data.*.invoice_number', ['INV-2', 'INV-1', 'ACME-3']);
    }

    public function test_an_invoice_name_is_saved_listed_searched_and_sorted(): void
    {
        $user = $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['name' => '  Website redesign  ']))
            ->assertCreated()
            ->assertJsonPath('data.name', 'Website redesign');
        $created = $this->postJson('/api/v1/invoices', $this->payload(['name' => 'Annual retainer']))->json('data');
        $id = $created['id'];
        $this->postJson('/api/v1/invoices', $this->payload())->assertJsonPath('data.name', null);

        $this->getJson('/api/v1/invoices?q=redesign')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Website redesign');
        $this->getJson('/api/v1/invoices?sort=name')->assertOk()->assertJsonPath('data.*.name', [null, 'Annual retainer', 'Website redesign']);

        $this->putJson("/api/v1/invoices/{$id}", [...$this->payload(['name' => null, 'invoice_number' => $created['invoice_number']]), 'lock_version' => 1])->assertOk()->assertJsonPath('data.name', null);
        $this->assertDatabaseHas('invoices', ['id' => $id, 'user_id' => $user->id, 'name' => null]);
    }

    public function test_an_invoice_keeps_its_recipient_snapshot_when_the_contact_changes(): void
    {
        $user = $this->signIn();
        $contactId = $this->postJson('/api/v1/contacts', ['contact_type' => 'individual', 'first_name' => 'Ada', 'last_name' => 'Lovelace', 'primary_email' => 'ada@old.test'])->json('data.id');

        $invoice = $this->postJson('/api/v1/invoices', $this->payload([
            'contact_id' => $contactId,
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@old.test'],
        ]))->assertCreated()->assertJsonPath('data.contact_id', $contactId)->json('data');

        $this->putJson("/api/v1/contacts/{$contactId}", ['contact_type' => 'individual', 'first_name' => 'Ada', 'last_name' => 'King', 'primary_email' => 'ada@new.test'])->assertOk();
        $this->deleteJson("/api/v1/contacts/{$contactId}")->assertNoContent();

        $this->getJson("/api/v1/invoices/{$invoice['id']}")
            ->assertJsonPath('data.contact_id', $contactId)
            ->assertJsonPath('data.recipient_details.name', 'Ada Lovelace')
            ->assertJsonPath('data.recipient_details.email', 'ada@old.test');
        // Saving the invoice again keeps the link to the deleted contact and the invoice's own details.
        $this->putJson("/api/v1/invoices/{$invoice['id']}", [...$this->payload(['contact_id' => $contactId, 'invoice_number' => $invoice['invoice_number'], 'recipient_details' => ['name' => 'Ada Lovelace']]), 'lock_version' => 1])
            ->assertOk()->assertJsonPath('data.contact_id', $contactId);
        $this->assertSame($user->id, Invoice::findOrFail($invoice['id'])->user_id);
    }

    public function test_an_invoice_cannot_be_addressed_to_another_users_contact(): void
    {
        $theirs = Contact::factory()->create();
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['contact_id' => $theirs->id]))->assertUnprocessable()->assertJsonValidationErrors('contact_id');
        $this->postJson('/api/v1/invoices', $this->payload(['contact_id' => 999999]))->assertUnprocessable()->assertJsonValidationErrors('contact_id');
    }

    public function test_an_invoice_name_has_a_length_limit(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/invoices', $this->payload(['name' => str_repeat('x', 151)]))->assertUnprocessable()->assertJsonValidationErrors('name');
    }

    public function test_index_paginates(): void
    {
        $user = $this->signIn();
        Invoice::factory()->for($user)->count(7)->create();

        $this->getJson('/api/v1/invoices?per_page=5&page=2')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.last_page', 2);
    }

    public function test_index_rejects_a_sort_column_outside_the_allow_list_with_422(): void
    {
        $this->signIn();

        $this->getJson('/api/v1/invoices?sort=password')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sort']);
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'invoice_date' => '2026-10-27',
            'due_date' => '2026-11-26',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio North', 'email' => 'billing@studio.test'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'company' => 'Acme Corp'],
            'items' => [['description' => 'Consulting', 'quantity' => 1, 'unit_price' => '100']],
            ...$overrides,
        ];
    }
}
