<?php

namespace Tests\Feature\Api\V1;

use App\Models\Contact;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ContactControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_requires_a_token(): void
    {
        $this->getJson('/api/v1/contacts')->assertUnauthorized();
        $this->postJson('/api/v1/contacts', [])->assertUnauthorized();
    }

    public function test_creates_a_contact_with_emails_address_and_defaults(): void
    {
        $user = $this->signIn();

        $response = $this->postJson('/api/v1/contacts', [
            'contact_type' => 'company',
            'first_name' => ' Ada ',
            'last_name' => 'Lovelace',
            'company_name' => 'Analytical Engines Ltd',
            'primary_email' => 'ada@engines.test',
            'emails' => [['email' => 'accounts@engines.test', 'label' => 'Accounts'], ['email' => 'ADA@engines.test'], ['email' => 'accounts@engines.test']],
            'phone' => '+63 900 000 0000',
            'billing_address' => ['line1' => '21 Engine Way', 'city' => 'Cagayan de Oro', 'postal_code' => '9000', 'country' => 'Philippines'],
            'tax_id' => 'TIN-123',
            'default_currency' => 'PHP',
            'default_payment_terms' => 'Net 15',
            'default_tax_settings' => ['tax_rate' => '12'],
            'notes' => 'Prefers email.',
        ])->assertCreated();

        $response->assertJsonPath('data.display_name', 'Analytical Engines Ltd')
            ->assertJsonPath('data.first_name', 'Ada')
            ->assertJsonPath('data.primary_email', 'ada@engines.test')
            ->assertJsonPath('data.emails.*.email', ['ada@engines.test', 'accounts@engines.test'])
            ->assertJsonPath('data.emails.0.is_primary', true)
            ->assertJsonPath('data.emails.1.label', 'Accounts')
            ->assertJsonPath('data.billing_address.line2', null)
            ->assertJsonPath('data.invoices_count', 0)
            ->assertJsonPath('data.recipient', [
                'name' => 'Ada Lovelace',
                'company' => 'Analytical Engines Ltd',
                'address' => "21 Engine Way\nCagayan de Oro 9000\nPhilippines",
                'email' => 'ada@engines.test',
                'phone' => '+63 900 000 0000',
                'tax_id' => 'TIN-123',
            ]);
        $this->assertDatabaseHas('contacts', ['user_id' => $user->id, 'display_name' => 'Analytical Engines Ltd']);
    }

    public function test_a_name_or_company_is_required_and_emails_must_be_valid(): void
    {
        $this->signIn();

        $this->postJson('/api/v1/contacts', ['contact_type' => 'individual'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['display_name' => 'Enter a name or a company name.']);
        $this->postJson('/api/v1/contacts', ['contact_type' => 'individual', 'first_name' => 'Ada', 'primary_email' => 'not-an-email', 'emails' => [['email' => 'also bad']]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['primary_email', 'emails.0.email']);
        $this->postJson('/api/v1/contacts', ['contact_type' => 'robot', 'first_name' => 'Ada', 'default_currency' => 'XXX', 'billing_address' => ['street' => 'x']])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['contact_type', 'default_currency', 'billing_address']);

        // Optional fields really are optional.
        $this->postJson('/api/v1/contacts', ['contact_type' => 'individual', 'first_name' => 'Ada'])
            ->assertCreated()
            ->assertJsonPath('data.display_name', 'Ada')
            ->assertJsonPath('data.primary_email', null)
            ->assertJsonPath('data.emails', []);
    }

    public function test_updates_replace_the_details_and_emails(): void
    {
        $user = $this->signIn();
        $id = $this->postJson('/api/v1/contacts', ['contact_type' => 'individual', 'first_name' => 'Ada', 'primary_email' => 'ada@one.test', 'emails' => [['email' => 'old@one.test']], 'phone' => '1'])->json('data.id');

        $this->putJson("/api/v1/contacts/{$id}", ['contact_type' => 'individual', 'first_name' => 'Ada', 'last_name' => 'King', 'primary_email' => 'ada@two.test'])
            ->assertOk()
            ->assertJsonPath('data.display_name', 'Ada King')
            ->assertJsonPath('data.phone', null)
            ->assertJsonPath('data.emails.*.email', ['ada@two.test']);
        $this->assertDatabaseMissing('contact_emails', ['email' => 'old@one.test']);
        $this->assertSame(1, $user->contacts()->count());
    }

    public function test_lists_searches_sorts_and_counts_invoices(): void
    {
        $user = $this->signIn();
        $acme = Contact::factory()->for($user)->withEmail('billing@acme.test')->create(['display_name' => 'Acme Corp', 'company_name' => 'Acme Corp']);
        $zed = Contact::factory()->for($user)->create(['display_name' => 'Zed Ltd']);
        Contact::factory()->for($user)->create(['display_name' => 'Bravo']);
        Contact::factory()->withEmail('billing@acme.test')->create(['display_name' => 'Acme of someone else']);
        $acme->emails()->create(['email' => 'second@acme-mail.test']);
        Invoice::factory()->for($user)->count(2)->sequence(['invoice_date' => '2026-01-05'], ['invoice_date' => '2026-03-09'])->create(['contact_id' => $acme->id]);
        Invoice::factory()->for($user)->create(['contact_id' => $zed->id, 'invoice_date' => '2026-02-01']);

        $this->getJson('/api/v1/contacts')->assertOk()->assertJsonPath('data.*.display_name', ['Acme Corp', 'Bravo', 'Zed Ltd']);
        $this->getJson('/api/v1/contacts?sort=-invoices')
            ->assertJsonPath('data.0.display_name', 'Acme Corp')
            ->assertJsonPath('data.0.invoices_count', 2)
            ->assertJsonPath('data.0.last_invoice_date', '2026-03-09');
        $this->getJson('/api/v1/contacts?q=acme-mail')->assertJsonPath('data.*.display_name', ['Acme Corp']);
        $this->getJson('/api/v1/contacts?q=billing@acme')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/contacts?q=zed')->assertJsonPath('data.*.display_name', ['Zed Ltd']);
        $this->getJson('/api/v1/contacts?per_page=5&page=2')->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('meta.total', 3);
        $this->getJson('/api/v1/contacts?sort=secret')->assertUnprocessable();
    }

    public function test_another_users_contact_answers_404_everywhere(): void
    {
        $theirs = Contact::factory()->create();
        $this->signIn();

        $this->getJson("/api/v1/contacts/{$theirs->id}")->assertNotFound();
        $this->putJson("/api/v1/contacts/{$theirs->id}", ['contact_type' => 'individual', 'first_name' => 'Mine'])->assertNotFound();
        $this->deleteJson("/api/v1/contacts/{$theirs->id}")->assertNotFound();
        $this->getJson("/api/v1/contacts/{$theirs->id}/invoices")->assertNotFound();
        $this->postJson("/api/v1/contacts/{$theirs->id}/emails", ['email' => 'x@y.test'])->assertNotFound();
        $this->assertSame($theirs->display_name, $theirs->fresh()->display_name);
    }

    public function test_deleting_a_contact_hides_it_but_keeps_invoices_and_their_link(): void
    {
        $user = $this->signIn();
        $contact = Contact::factory()->for($user)->create();
        $invoice = Invoice::factory()->for($user)->create(['contact_id' => $contact->id, 'recipient_details' => ['name' => 'Kept Name']]);

        $this->deleteJson("/api/v1/contacts/{$contact->id}")->assertNoContent();

        $this->getJson("/api/v1/contacts/{$contact->id}")->assertNotFound();
        $this->getJson('/api/v1/contacts')->assertJsonCount(0, 'data');
        $this->assertSame($contact->id, $invoice->fresh()->contact_id);
        $this->assertSame('Kept Name', $invoice->fresh()->recipient_details['name']);
    }

    public function test_lists_the_contacts_invoices_newest_first(): void
    {
        $user = $this->signIn();
        $contact = Contact::factory()->for($user)->create();
        Invoice::factory()->for($user)->create(['contact_id' => $contact->id, 'invoice_number' => 'A-1', 'invoice_date' => '2026-01-01']);
        Invoice::factory()->for($user)->create(['contact_id' => $contact->id, 'invoice_number' => 'A-2', 'invoice_date' => '2026-05-01']);
        Invoice::factory()->for($user)->create(['invoice_number' => 'OTHER']);

        $this->getJson("/api/v1/contacts/{$contact->id}/invoices")->assertOk()->assertJsonPath('data.*.invoice_number', ['A-2', 'A-1']);
    }

    public function test_adds_an_email_and_makes_the_first_one_primary(): void
    {
        $user = $this->signIn();
        $contact = Contact::factory()->for($user)->create();

        $this->postJson("/api/v1/contacts/{$contact->id}/emails", ['email' => 'first@x.test'])->assertOk()->assertJsonPath('data.primary_email', 'first@x.test');
        $this->postJson("/api/v1/contacts/{$contact->id}/emails", ['email' => 'second@x.test', 'label' => 'Billing'])
            ->assertOk()
            ->assertJsonPath('data.primary_email', 'first@x.test')
            ->assertJsonPath('data.emails.*.email', ['first@x.test', 'second@x.test']);
        $this->postJson("/api/v1/contacts/{$contact->id}/emails", ['email' => 'FIRST@x.test'])->assertJsonCount(2, 'data.emails');
        $this->postJson("/api/v1/contacts/{$contact->id}/emails", ['email' => 'nope'])->assertUnprocessable();
    }

    public function test_finds_possible_duplicates_by_email_or_name_without_crossing_accounts(): void
    {
        $user = $this->signIn();
        $byEmail = Contact::factory()->for($user)->withEmail('ada@acme.test')->create(['display_name' => 'Ada L.']);
        $byName = Contact::factory()->for($user)->create(['display_name' => 'Globex Corporation']);
        Contact::factory()->withEmail('ada@acme.test')->create(['display_name' => 'Globex Corporation']);

        $this->getJson('/api/v1/contacts/duplicates?'.http_build_query(['name' => 'globex corporation', 'emails' => ['ADA@acme.test']]))
            ->assertOk()
            ->assertJsonPath('data.*.id', [$byEmail->id, $byName->id]);
        $this->getJson('/api/v1/contacts/duplicates?'.http_build_query(['name' => 'Globex Corporation', 'ignore' => $byName->id]))->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/contacts/duplicates')->assertJsonCount(0, 'data');
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }
}
