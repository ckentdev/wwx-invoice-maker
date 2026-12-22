<?php

namespace Tests\Feature\Policies;

use App\Models\InvoiceTemplate;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class InvoiceTemplatePolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_any_user_can_view_a_built_in_template(): void
    {
        $template = InvoiceTemplate::factory()->system()->create();

        $this->assertTrue(Gate::forUser(User::factory()->create())->allows('view', $template));
    }

    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    public function test_nobody_can_change_a_built_in_template(string $ability): void
    {
        $template = InvoiceTemplate::factory()->system()->create();

        $response = Gate::forUser(User::factory()->create())->inspect($ability, $template);

        $this->assertTrue($response->denied());
        $this->assertNull($response->status());
    }

    #[TestWith(['view'])]
    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    public function test_owner_is_allowed_on_a_custom_template(string $ability): void
    {
        $template = InvoiceTemplate::factory()->create();

        $this->assertTrue(Gate::forUser($template->user)->allows($ability, $template));
    }

    #[TestWith(['view'])]
    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    public function test_another_user_is_denied_as_not_found_on_a_custom_template(string $ability): void
    {
        $template = InvoiceTemplate::factory()->create();

        $response = Gate::forUser(User::factory()->create())->inspect($ability, $template);

        $this->assertTrue($response->denied());
        $this->assertSame(404, $response->status());
    }
}
