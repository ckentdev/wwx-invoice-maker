<?php

namespace Tests\Feature\Api\V1;

use App\Models\Contact;
use App\Models\Invoice;
use App\Models\StickyNote;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SearchControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/search?q=invoice')->assertUnauthorized();
    }

    public function test_finds_the_users_notes_by_title_or_body(): void
    {
        $user = User::factory()->create();
        $byTitle = StickyNote::factory()->for($user)->create(['title' => 'Chase Acme invoice', 'body' => 'Call Monday']);
        $byBody = StickyNote::factory()->for($user)->create(['title' => null, 'body' => 'Send the acme quote']);
        StickyNote::factory()->for($user)->create(['title' => 'Groceries', 'body' => 'Milk']);
        Sanctum::actingAs($user);

        $response = $this->getJson('/api/v1/search?q=acme')->assertOk();

        $this->assertEqualsCanonicalizing([$byTitle->id, $byBody->id], $response->json('data.*.id'));
        $response->assertJsonFragment(['type' => 'note', 'id' => $byTitle->id, 'title' => 'Chase Acme invoice', 'subtitle' => 'Call Monday', 'link' => null]);
    }

    public function test_finds_an_invoice_by_its_name_and_shows_it_beside_the_client(): void
    {
        $user = User::factory()->create();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-9', 'name' => 'Website redesign', 'client_name' => 'Globex']);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/search?q=redesign')->assertOk()
            ->assertJsonFragment(['type' => 'invoice', 'id' => $invoice->id, 'title' => 'INV-9', 'subtitle' => 'Website redesign · Globex']);
    }

    public function test_finds_the_users_contacts_by_name_company_or_email(): void
    {
        $user = User::factory()->create();
        $contact = Contact::factory()->for($user)->withEmail('billing@globex.test')->create(['display_name' => 'Hank Scorpio', 'company_name' => 'Globex']);
        Contact::factory()->create(['display_name' => 'Globex elsewhere']);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/search?q=globex')->assertOk()
            ->assertJsonFragment(['type' => 'contact', 'id' => $contact->id, 'title' => 'Hank Scorpio', 'subtitle' => 'Globex · billing@globex.test', 'link' => "/contacts/{$contact->id}"])
            ->assertJsonMissing(['title' => 'Globex elsewhere']);
    }

    public function test_finds_the_users_invoices_by_number_or_client_with_a_link(): void
    {
        $user = User::factory()->create();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0007', 'client_name' => 'Globex']);
        Invoice::factory()->create(['invoice_number' => 'INV-2026-0008', 'client_name' => 'Globex']);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/search?q=globex')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['type' => 'invoice', 'id' => $invoice->id, 'title' => 'INV-2026-0007', 'subtitle' => 'Globex', 'link' => "/invoices/{$invoice->id}"],
            ]]);
    }

    public function test_does_not_return_other_users_notes(): void
    {
        StickyNote::factory()->create(['title' => 'Acme secret']);
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/search?q=acme')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_treats_like_wildcards_as_literal_characters(): void
    {
        $user = User::factory()->create();
        StickyNote::factory()->for($user)->create(['title' => 'Plain note', 'body' => 'Nothing special']);
        $discount = StickyNote::factory()->for($user)->create(['title' => '10% off', 'body' => null]);
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/search?q='.urlencode('0%'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $discount->id);
    }

    public function test_query_shorter_than_two_characters_returns_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/search?q=a')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['q' => 'The q field must be at least 2 characters.']);
    }
}
