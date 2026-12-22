<?php

namespace Tests\Feature\Models;

use App\Models\InvoiceTemplate;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class InvoiceTemplateTest extends TestCase
{
    use RefreshDatabase;

    public function test_available_to_returns_built_in_templates_and_the_users_own_only(): void
    {
        $user = User::factory()->create();
        $builtIn = InvoiceTemplate::factory()->system()->create();
        $own = InvoiceTemplate::factory()->for($user)->create();
        InvoiceTemplate::factory()->create();

        $ids = InvoiceTemplate::availableTo($user)->pluck('id')->all();

        $this->assertEqualsCanonicalizing([$builtIn->id, $own->id], $ids);
    }
}
