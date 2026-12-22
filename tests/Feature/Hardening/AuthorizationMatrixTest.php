<?php

namespace Tests\Feature\Hardening;

use App\Enums\EmailDeliveryStatus;
use App\Enums\RecurringRunStatus;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\InvoiceEmailTemplate;
use App\Models\InvoiceTemplate;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\StickyNote;
use App\Models\User;
use App\Notifications\AutomationAlert;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route as Router;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Walks every API route, so a new endpoint is covered without being listed here: without a token every route
 * except sign-in, registration and signed asset links answers 401, and with another account's token every route
 * that names a record answers 403 or 404 and changes nothing.
 */
class AuthorizationMatrixTest extends TestCase
{
    use RefreshDatabase;

    /** Routes that are public by design: signing in, and short-lived signed links for files. */
    private const PUBLIC = ['api/v1/auth/login', 'api/v1/auth/register', 'api/v1/auth/google', 'api/v1/auth/google/redirect', 'api/v1/auth/google/callback', 'api/v1/auth/google/exchange', 'api/v1/assets/{asset}/file', 'api/v1/invoices/{invoice}/pdf/file'];

    public function test_every_route_needs_a_signed_in_user(): void
    {
        foreach ($this->routes() as $route) {
            if (in_array($route->uri(), self::PUBLIC, true)) {
                continue;
            }
            $method = $route->methods()[0];
            $uri = '/'.preg_replace('/\{\w+\??\}/', '1', $route->uri());

            $this->assertSame(401, $this->json($method, $uri)->status(), "{$method} {$uri} answered without a token.");
        }
    }

    public function test_no_route_lets_another_account_see_or_change_a_record(): void
    {
        Queue::fake();
        $owner = User::factory()->create();
        $records = $this->recordsOf($owner);
        $before = $this->snapshot();

        Sanctum::actingAs(User::factory()->create());
        $checked = 0;
        foreach ($this->routes() as $route) {
            preg_match_all('/\{(\w+)\??\}/', $route->uri(), $matches);
            if ($matches[1] === [] || in_array($route->uri(), self::PUBLIC, true)) {
                continue;
            }
            $uri = '/'.preg_replace_callback('/\{(\w+)\??\}/', fn (array $match): string => (string) $this->idFor($match[1], $route->uri(), $records), $route->uri());
            $method = $route->methods()[0];

            $status = $this->json($method, $uri, $this->bodyFor($route->uri()))->status();
            $this->assertContains($status, [403, 404], "{$method} {$uri} answered {$status} to another account.");
            $checked++;
        }

        $this->assertGreaterThan(40, $checked);
        $this->assertSame($before, $this->snapshot(), 'Another account changed something it does not own.');
        Queue::assertNothingPushed();
    }

    /**
     * @return list<Route>
     */
    private function routes(): array
    {
        return array_values(array_filter(Router::getRoutes()->getRoutes(), fn (Route $route): bool => str_starts_with($route->uri(), 'api/v1/')));
    }

    /**
     * One of each kind of record the owner can have, in a state every action applies to.
     *
     * @return array<string, int|string>
     */
    private function recordsOf(User $owner): array
    {
        $invoice = Invoice::factory()->for($owner)->create();
        $rule = RecurringInvoiceRule::factory()->for($owner)->create();
        $run = new RecurringInvoiceRun;
        $run->forceFill([
            'recurring_invoice_rule_id' => $rule->id,
            'user_id' => $owner->id,
            'scheduled_for' => now(),
            'kind' => 'manual',
            'status' => RecurringRunStatus::Failed,
            'approval_status' => 'awaiting',
            'invoice_id' => $invoice->id,
            'idempotency_key' => "rule:{$rule->id}:matrix",
        ])->save();
        $delivery = InvoiceEmailDelivery::factory()->for($invoice)->create(['user_id' => $owner->id]);
        $delivery->forceFill(['status' => EmailDeliveryStatus::Pending, 'scheduled_at' => now()->addDay()])->save();
        $owner->notifyNow(new AutomationAlert('failure', 'Failed', 'It failed.', '/emails'));

        return [
            'invoice' => $invoice->id,
            'contact' => Contact::factory()->for($owner)->create()->id,
            'invoice_template' => InvoiceTemplate::factory()->create(['user_id' => $owner->id])->id,
            'email_template' => InvoiceEmailTemplate::factory()->create(['user_id' => $owner->id])->id,
            'delivery' => $delivery->id,
            'recurring_invoice' => $rule->id,
            'run' => $run->id,
            'notification' => (string) $owner->notifications()->value('id'),
            'sticky_note' => StickyNote::factory()->create(['user_id' => $owner->id])->id,
        ];
    }

    /**
     * @param  array<string, int|string>  $records
     */
    private function idFor(string $parameter, string $uri, array $records): int|string
    {
        if ($parameter === 'template') {
            return str_contains($uri, 'invoice-email-templates') ? $records['email_template'] : $records['invoice_template'];
        }

        return $records[$parameter] ?? throw new \LogicException("No record for route parameter {$parameter} in {$uri}; add one to recordsOf().");
    }

    /**
     * A body that passes validation where one is needed, so a refusal comes from ownership, not from bad input.
     *
     * @return array<string, mixed>
     */
    private function bodyFor(string $uri): array
    {
        $email = ['to' => 'x@example.test', 'cc' => [], 'bcc' => [], 'subject' => 'Hi', 'body' => 'Hello', 'attach_pdf' => false, 'idempotency_key' => 'matrix-key-1', 'send_at' => now()->addDay()->toIso8601String()];

        return str_contains($uri, 'email') || str_ends_with($uri, '/send') || str_ends_with($uri, '/schedule-email') ? $email : [];
    }

    /**
     * Everything another account might change.
     *
     * @return array<string, mixed>
     */
    private function snapshot(): array
    {
        return [
            'invoices' => Invoice::withTrashed()->get(['id', 'status', 'lock_version', 'deleted_at'])->toArray(),
            'contacts' => Contact::withTrashed()->get(['id', 'display_name', 'deleted_at'])->toArray(),
            'templates' => InvoiceTemplate::query()->get(['id', 'name', 'updated_at'])->toArray(),
            'email_templates' => InvoiceEmailTemplate::query()->get(['id', 'name', 'updated_at'])->toArray(),
            'deliveries' => InvoiceEmailDelivery::query()->get(['id', 'status', 'scheduled_at', 'recipient_email'])->toArray(),
            'rules' => RecurringInvoiceRule::withTrashed()->get(['id', 'status', 'name', 'deleted_at'])->toArray(),
            'runs' => RecurringInvoiceRun::query()->get(['id', 'status', 'approval_status'])->toArray(),
            'notifications' => DB::table('notifications')->get(['id', 'read_at'])->map(fn (object $row): array => (array) $row)->all(),
            'notes' => StickyNote::query()->get(['id', 'title', 'updated_at'])->toArray(),
        ];
    }
}
