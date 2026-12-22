<?php

namespace Tests\Feature\Models;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class InvoiceTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_database_rejects_a_duplicate_number_for_the_same_user(): void
    {
        $user = User::factory()->create();
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001']);

        $this->expectException(UniqueConstraintViolationException::class);

        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001']);
    }

    public function test_different_users_may_use_the_same_number(): void
    {
        Invoice::factory()->create(['invoice_number' => 'INV-2026-0001']);
        Invoice::factory()->create(['invoice_number' => 'INV-2026-0001']);

        $this->assertSame(2, Invoice::where('invoice_number', 'INV-2026-0001')->count());
    }

    public function test_a_soft_deleted_invoice_still_holds_its_number(): void
    {
        $user = User::factory()->create();
        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001'])->delete();

        $this->expectException(UniqueConstraintViolationException::class);

        Invoice::factory()->for($user)->create(['invoice_number' => 'INV-2026-0001']);
    }

    public function test_items_are_returned_in_position_order(): void
    {
        $invoice = Invoice::factory()->create();
        $third = InvoiceItem::factory()->for($invoice)->create(['position' => 2]);
        $first = InvoiceItem::factory()->for($invoice)->create(['position' => 0]);
        $second = InvoiceItem::factory()->for($invoice)->create(['position' => 1]);

        $this->assertSame([$first->id, $second->id, $third->id], $invoice->items->pluck('id')->all());
    }

    public function test_totals_and_ownership_cannot_be_mass_assigned(): void
    {
        $invoice = new Invoice([
            'user_id' => 99,
            'grand_total' => '1000000',
            'lock_version' => 50,
            'duplicated_from_id' => 7,
            'number_is_manual' => true,
        ]);

        $this->assertNull($invoice->user_id);
        $this->assertNull($invoice->grand_total);
        $this->assertSame(1, $invoice->lock_version);
        $this->assertNull($invoice->duplicated_from_id);
        $this->assertFalse($invoice->number_is_manual);
    }

    public function test_deleting_a_user_deletes_their_invoices_and_items(): void
    {
        $item = InvoiceItem::factory()->create();
        $invoice = $item->invoice;

        $invoice->user->delete();

        $this->assertDatabaseMissing('invoices', ['id' => $invoice->id]);
        $this->assertModelMissing($item);
    }
}
