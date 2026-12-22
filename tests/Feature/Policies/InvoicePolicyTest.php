<?php

namespace Tests\Feature\Policies;

use App\Models\Invoice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class InvoicePolicyTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['view'])]
    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    #[TestWith(['restore'])]
    public function test_owner_is_allowed(string $ability): void
    {
        $invoice = Invoice::factory()->create();

        $this->assertTrue(Gate::forUser($invoice->user)->inspect($ability, $invoice)->allowed());
    }

    #[TestWith(['view'])]
    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    #[TestWith(['restore'])]
    public function test_another_user_is_denied_as_not_found(string $ability): void
    {
        $invoice = Invoice::factory()->create();

        $response = Gate::forUser(User::factory()->create())->inspect($ability, $invoice);

        $this->assertTrue($response->denied());
        $this->assertSame(404, $response->status());
    }

    public function test_nobody_can_permanently_delete_an_invoice(): void
    {
        $invoice = Invoice::factory()->create();

        $this->assertFalse(Gate::forUser($invoice->user)->allows('forceDelete', $invoice));
    }

    public function test_any_user_can_list_and_create_invoices(): void
    {
        $user = User::factory()->create();

        $this->assertTrue(Gate::forUser($user)->allows('viewAny', Invoice::class));
        $this->assertTrue(Gate::forUser($user)->allows('create', Invoice::class));
    }
}
