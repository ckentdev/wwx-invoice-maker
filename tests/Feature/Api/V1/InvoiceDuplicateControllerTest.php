<?php

namespace Tests\Feature\Api\V1;

use App\Enums\DiscountType;
use App\Enums\DuplicateDueDate;
use App\Enums\DuplicateInvoiceDate;
use App\Enums\InvoiceStatus;
use App\Models\AccountSetting;
use App\Models\Asset;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use App\Support\Layout\LayoutSpec;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceDuplicateControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-10-27 09:00:00');
    }

    public function test_returns_401_without_a_token(): void
    {
        $invoice = Invoice::factory()->create();

        $this->postJson("/api/v1/invoices/{$invoice->id}/duplicate")->assertUnauthorized();
    }

    public function test_returns_404_for_another_users_invoice_and_creates_nothing(): void
    {
        $invoice = Invoice::factory()->create();
        Sanctum::actingAs(User::factory()->create());

        $this->postJson("/api/v1/invoices/{$invoice->id}/duplicate")->assertNotFound();

        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_copies_every_part_of_the_invoice_into_a_new_draft_with_a_new_number(): void
    {
        [$user, $source] = $this->sourceInvoice();

        $response = $this->postJson("/api/v1/invoices/{$source->id}/duplicate")->assertCreated();
        $copy = Invoice::with('items')->findOrFail($response->json('data.id'));

        $this->assertNotSame($source->id, $copy->id);
        $this->assertSame('INV-2026-0001', $copy->invoice_number);
        $this->assertFalse($copy->number_is_manual);
        $this->assertSame(InvoiceStatus::Draft, $copy->status);
        $this->assertSame($source->id, $copy->duplicated_from_id);
        $this->assertSame($source->name, $copy->name);
        $this->assertSame($source->contact_id, $copy->contact_id);
        $this->assertTrue($copy->user->is($user));
        foreach (['title', 'currency', 'decimal_places', 'tax_mode', 'invoice_discount_type', 'invoice_discount_value', 'discount_applies', 'extra_charges', 'sender_details', 'recipient_details', 'reference_number', 'purchase_order_number', 'payment_terms', 'introduction', 'notes', 'terms', 'payment_instructions', 'footer_text', 'hidden_fields', 'formatting', 'layout_config', 'template_id', 'subtotal', 'grand_total'] as $field) {
            $this->assertEquals($source->{$field}, $copy->{$field}, "{$field} should be copied");
        }
        $this->assertSame(
            $source->items->map->only(['description', 'quantity', 'unit', 'unit_price', 'discount_type', 'discount_value', 'tax_rate', 'line_total'])->all(),
            $copy->items->map->only(['description', 'quantity', 'unit', 'unit_price', 'discount_type', 'discount_value', 'tax_rate', 'line_total'])->all(),
        );
        $this->assertEmpty(array_intersect($source->items->pluck('id')->all(), $copy->items->pluck('id')->all()), 'Line items must be new rows.');
    }

    public function test_leaves_the_original_invoice_untouched(): void
    {
        [, $source] = $this->sourceInvoice();
        $before = $this->snapshot($source);

        $copyId = $this->postJson("/api/v1/invoices/{$source->id}/duplicate")->assertCreated()->json('data.id');
        $copy = Invoice::findOrFail($copyId);
        $copy->items()->first()->update(['description' => 'Changed on the copy']);
        $copy->forceFill(['notes' => 'Changed on the copy'])->save();

        $this->assertSame($before, $this->snapshot($source->fresh()));
    }

    public function test_dates_the_copy_today_and_recalculates_the_due_date_by_default(): void
    {
        [$user, $source] = $this->sourceInvoice();
        AccountSetting::factory()->for($user)->create(['payment_terms_days' => 14]);

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate", ['today' => '2026-10-28'])
            ->assertJsonPath('data.invoice_date', '2026-10-28')
            ->assertJsonPath('data.due_date', '2026-11-11');
    }

    public function test_can_keep_the_original_date_and_the_gap_to_the_due_date(): void
    {
        [$user, $source] = $this->sourceInvoice();
        AccountSetting::factory()->for($user)->create([
            'duplicate_invoice_date' => DuplicateInvoiceDate::Original,
            'duplicate_due_date' => DuplicateDueDate::Preserve,
        ]);

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate")
            ->assertJsonPath('data.invoice_date', '2026-01-10')
            ->assertJsonPath('data.due_date', '2026-01-20');
    }

    public function test_preserving_the_gap_counts_from_the_new_invoice_date(): void
    {
        [$user, $source] = $this->sourceInvoice();
        AccountSetting::factory()->for($user)->create(['duplicate_due_date' => DuplicateDueDate::Preserve]);

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate")
            ->assertJsonPath('data.invoice_date', '2026-10-27')
            ->assertJsonPath('data.due_date', '2026-11-06');
    }

    public function test_an_invoice_without_a_due_date_stays_without_one(): void
    {
        [, $source] = $this->sourceInvoice(['due_date' => null]);

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate")->assertJsonPath('data.due_date', null);
    }

    public function test_accepts_a_manual_number_for_the_copy(): void
    {
        [, $source] = $this->sourceInvoice();

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate", ['invoice_number' => 'CUSTOM-9'])
            ->assertCreated()
            ->assertJsonPath('data.invoice_number', 'CUSTOM-9')
            ->assertJsonPath('data.number_is_manual', true);
    }

    public function test_rejects_a_manual_number_already_in_use_with_422(): void
    {
        [, $source] = $this->sourceInvoice();

        $this->postJson("/api/v1/invoices/{$source->id}/duplicate", ['invoice_number' => $source->invoice_number])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice_number' => 'This invoice number is already used by another invoice.']);
    }

    public function test_consecutive_duplicates_get_consecutive_numbers(): void
    {
        [, $source] = $this->sourceInvoice();

        $first = $this->postJson("/api/v1/invoices/{$source->id}/duplicate")->json('data.invoice_number');
        $second = $this->postJson("/api/v1/invoices/{$source->id}/duplicate")->json('data.invoice_number');

        $this->assertSame(['INV-2026-0001', 'INV-2026-0002'], [$first, $second]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array{User, Invoice}
     */
    private function sourceInvoice(array $overrides = []): array
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $logo = Asset::factory()->for($user)->create();
        $layout = LayoutSpec::defaultLayout();
        $layout['page']['size'] = 'Letter';

        $source = Invoice::factory()->for($user)->create([
            'invoice_number' => 'OLD-77',
            'name' => 'Website redesign',
            'contact_id' => Contact::factory()->for($user)->create()->id,
            'invoice_date' => '2026-01-10',
            'due_date' => '2026-01-20',
            'currency' => 'EUR',
            'invoice_discount_type' => DiscountType::Percent,
            'invoice_discount_value' => '5',
            'extra_charges' => [['label' => 'Shipping', 'amount' => '12.50', 'tax_rate' => null]],
            'sender_details' => ['name' => 'Studio North', 'logo_asset_id' => $logo->id],
            'reference_number' => 'REF-1',
            'notes' => 'Original notes',
            'terms' => 'Net 10',
            'hidden_fields' => ['purchase_order_number'],
            'formatting' => ['locale' => 'de-DE'],
            'layout_config' => $layout,
            'subtotal' => '300.0000',
            'grand_total' => '297.5000',
            ...$overrides,
        ]);
        InvoiceItem::factory()->for($source)->create(['position' => 0, 'description' => 'Design', 'quantity' => '2', 'unit_price' => '100', 'line_total' => '200.0000', 'line_subtotal' => '200.0000']);
        InvoiceItem::factory()->for($source)->create(['position' => 1, 'description' => 'Hosting', 'quantity' => '1', 'unit_price' => '100', 'line_total' => '100.0000', 'line_subtotal' => '100.0000']);

        return [$user, $source->fresh(['items'])];
    }

    /**
     * @return array<string, mixed>
     */
    private function snapshot(Invoice $invoice): array
    {
        return [
            'invoice' => collect($invoice->fresh()->getAttributes())->except(['updated_at'])->all(),
            'items' => $invoice->items()->get()->map(fn (InvoiceItem $item) => collect($item->getAttributes())->except(['updated_at'])->all())->all(),
        ];
    }
}
