<?php

namespace Tests\Feature\Recurring;

use App\Contracts\PdfRenderer;
use App\Enums\EmailDeliveryStatus;
use App\Enums\RecurringRuleStatus;
use App\Enums\RecurringRunStatus;
use App\Jobs\GenerateRecurringInvoice;
use App\Mail\InvoiceMail;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\User;
use App\Services\Recurring\RecurringInvoicePlanner;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FakePdfRenderer;
use Tests\TestCase;

class RecurringInvoiceTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Invoice $source;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(CarbonImmutable::parse('2026-10-27 08:00:00', 'UTC'));
        $this->user = User::factory()->create(['name' => 'Studio North']);
        Sanctum::actingAs($this->user);
        $this->app->instance(PdfRenderer::class, new FakePdfRenderer);
        $id = $this->postJson('/api/v1/invoices', [
            'invoice_number' => 'SRC-1',
            'invoice_date' => '2026-10-01',
            'due_date' => '2026-10-31',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'notes' => 'Thank you!',
            'items' => [['description' => 'Retainer', 'quantity' => 1, 'unit_price' => '1000', 'tax_rate' => '12']],
        ])->assertCreated()->json('data.id');
        $this->source = Invoice::findOrFail($id);
    }

    public function test_creates_a_recurring_invoice_from_an_invoice_and_plans_its_first_run(): void
    {
        $response = $this->postJson('/api/v1/recurring-invoices', $this->payload())->assertCreated();

        $response->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.summary', 'Monthly on day 1 at 09:00 (Asia/Manila)')
            ->assertJsonPath('data.invoice.recipient_details.name', 'Ada Lovelace')
            ->assertJsonPath('data.invoice.due_days', 30)
            ->assertJsonPath('data.invoice.total', '$1,120.00')
            ->assertJsonPath('data.upcoming.0', '2026-11-01T01:00:00+00:00')
            ->assertJsonCount(5, 'data.upcoming');
        $this->assertSame('2026-11-01 01:00:00', RecurringInvoiceRule::sole()->next_run_at->toDateTimeString());
    }

    public function test_validates_the_schedule_the_source_and_the_content(): void
    {
        $other = Invoice::factory()->create();
        $this->postJson('/api/v1/recurring-invoices', $this->payload(['source_invoice_id' => $other->id, 'timezone' => 'Mars/Olympus', 'time' => '25:00', 'end_at' => '2026-01-01']))
            ->assertUnprocessable()->assertJsonValidationErrors(['source_invoice_id', 'timezone', 'time', 'end_at']);
        $this->postJson('/api/v1/recurring-invoices', $this->payload(['recurrence_type' => 'custom']))
            ->assertUnprocessable()->assertJsonValidationErrors(['recurrence_interval', 'unit']);
        $this->postJson('/api/v1/recurring-invoices', $this->payload(['invoice' => ['items' => []]]))
            ->assertUnprocessable()->assertJsonValidationErrors('invoice.items');
        $this->postJson('/api/v1/recurring-invoices', $this->payload(['invoice' => ['recipient_details' => ['name' => '', 'company' => '']]]))
            ->assertUnprocessable()->assertJsonValidationErrors('invoice.recipient_details.name');
    }

    public function test_the_scheduler_makes_one_invoice_per_due_date_with_its_own_number_dates_and_totals(): void
    {
        $rule = $this->createRule();
        $this->travelTo(CarbonImmutable::parse('2026-11-01 01:00:30', 'UTC'));

        $this->artisan('recurring-invoices:dispatch')->assertSuccessful();
        $this->artisan('recurring-invoices:dispatch')->assertSuccessful();

        $invoice = Invoice::where('recurring_rule_id', $rule->id)->sole();
        $this->assertSame('INV-2026-0001', $invoice->invoice_number);
        $this->assertSame('2026-11-01', $invoice->invoice_date->toDateString());
        $this->assertSame('2026-12-01', $invoice->due_date->toDateString());
        $this->assertSame('1120.0000', (string) $invoice->grand_total);
        $this->assertSame('Ada Lovelace', $invoice->recipient_details['name']);
        $this->assertSame('draft', $invoice->status->value);

        $run = RecurringInvoiceRun::sole();
        $this->assertSame(RecurringRunStatus::Succeeded, $run->status);
        $this->assertSame($invoice->id, $run->invoice_id);
        $rule->refresh();
        $this->assertSame(1, $rule->generated_count);
        $this->assertSame('2026-12-01 01:00:00', $rule->next_run_at->toDateTimeString());
        $this->assertSame('Created by the recurring invoice “Monthly retainer”', $invoice->activities()->latest('id')->first()->description);
    }

    public function test_missed_dates_each_get_one_invoice_with_consecutive_numbers_up_to_a_limit(): void
    {
        $daily = $this->createRule(['recurrence_type' => 'daily', 'start_at' => '2026-10-28']);
        $this->travelTo(CarbonImmutable::parse('2026-10-31 02:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');

        // 09:00 in Manila is 01:00 UTC, so 31 October is already due at 02:00 UTC.
        $this->assertSame(['INV-2026-0001', 'INV-2026-0002', 'INV-2026-0003', 'INV-2026-0004'], Invoice::where('recurring_rule_id', $daily->id)->orderBy('id')->pluck('invoice_number')->all());
        $this->assertSame(['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31'], Invoice::where('recurring_rule_id', $daily->id)->orderBy('id')->get()->map(fn (Invoice $invoice) => $invoice->invoice_date->toDateString())->all());

        $this->travelTo(CarbonImmutable::parse('2026-11-30 02:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        $this->assertSame(4 + RecurringInvoicePlanner::MAX_CATCH_UP, Invoice::where('recurring_rule_id', $daily->id)->count());
        $this->assertTrue($daily->fresh()->next_run_at->isFuture());
    }

    public function test_a_run_never_makes_a_second_invoice_even_when_its_job_runs_again_or_after_a_crash(): void
    {
        $rule = $this->createRule();
        $this->travelTo(CarbonImmutable::parse('2026-11-01 02:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        $run = RecurringInvoiceRun::sole();

        // A duplicate job for a finished run does nothing.
        GenerateRecurringInvoice::dispatchSync($run->id);
        $this->assertSame(1, Invoice::where('recurring_rule_id', $rule->id)->count());

        // A worker that died after saving the invoice left the run "running": the next attempt links that invoice.
        $run->forceFill(['status' => RecurringRunStatus::Running, 'invoice_id' => null])->save();
        GenerateRecurringInvoice::dispatchSync($run->id);
        $this->assertSame(1, Invoice::where('recurring_rule_id', $rule->id)->count());
        $this->assertSame(RecurringRunStatus::Succeeded, $run->fresh()->status);
        $this->assertNotNull($run->fresh()->invoice_id);

        // The database itself refuses a second run for the same date.
        $this->assertSame(0, RecurringInvoiceRun::query()->insertOrIgnore(['recurring_invoice_rule_id' => $rule->id, 'user_id' => $this->user->id, 'scheduled_for' => $run->scheduled_for, 'status' => 'pending', 'idempotency_key' => 'other']));
    }

    public function test_pausing_skips_dates_and_resuming_does_not_make_them_up(): void
    {
        $rule = $this->createRule(['recurrence_type' => 'daily', 'start_at' => '2026-10-28']);
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/pause")->assertOk()->assertJsonPath('data.status', 'paused');

        $this->travelTo(CarbonImmutable::parse('2026-11-05 03:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        $this->assertSame(0, Invoice::where('recurring_rule_id', $rule->id)->count());

        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/resume")->assertOk()->assertJsonPath('data.status', 'active');
        $this->assertSame('2026-11-06 01:00:00', $rule->fresh()->next_run_at->toDateTimeString());
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/resume")->assertUnprocessable();
    }

    public function test_ends_after_the_number_of_invoices_and_cancel_stops_future_runs(): void
    {
        $limited = $this->createRule(['recurrence_type' => 'daily', 'start_at' => '2026-10-28', 'end_after_count' => 2]);
        $this->travelTo(CarbonImmutable::parse('2026-11-05 03:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        $this->assertSame(2, Invoice::where('recurring_rule_id', $limited->id)->count());
        $this->assertSame(RecurringRuleStatus::Completed, $limited->fresh()->status);

        $other = $this->createRule(['name' => 'Second']);
        $this->postJson("/api/v1/recurring-invoices/{$other->id}/cancel")->assertOk()->assertJsonPath('data.status', 'canceled')->assertJsonPath('data.next_run_at', null);
        $this->postJson("/api/v1/recurring-invoices/{$other->id}/run-now")->assertUnprocessable();
        $this->postJson("/api/v1/recurring-invoices/{$other->id}/resume")->assertUnprocessable();
    }

    public function test_run_now_makes_an_invoice_at_once_without_moving_the_schedule(): void
    {
        $rule = $this->createRule();
        $next = $rule->next_run_at->toDateTimeString();

        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now")->assertAccepted();

        $invoice = Invoice::where('recurring_rule_id', $rule->id)->sole();
        $this->assertSame('2026-10-27', $invoice->invoice_date->toDateString());
        $this->assertSame($next, $rule->fresh()->next_run_at->toDateTimeString());
        $this->getJson("/api/v1/recurring-invoices/{$rule->id}/runs")->assertJsonPath('data.0.kind', 'manual')->assertJsonPath('data.0.invoice.invoice_number', 'INV-2026-0001');
    }

    public function test_generated_invoices_and_the_rule_stay_independent(): void
    {
        $rule = $this->createRule();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $invoice = Invoice::where('recurring_rule_id', $rule->id)->sole();

        // Editing the generated invoice leaves the rule alone.
        $this->putJson("/api/v1/invoices/{$invoice->id}", [
            'invoice_number' => $invoice->invoice_number, 'lock_version' => $invoice->lock_version, 'invoice_date' => '2026-10-27', 'currency' => 'USD', 'decimal_places' => 2,
            'tax_mode' => 'exclusive', 'sender_details' => ['name' => 'Studio North'], 'recipient_details' => ['name' => 'Someone Else'], 'items' => [['description' => 'Changed', 'quantity' => 1, 'unit_price' => '5']],
        ])->assertOk();
        $this->assertSame('Ada Lovelace', $rule->fresh()->invoice_config['invoice']['recipient_details']['name']);

        // Editing the rule leaves the invoice it already made alone, and later invoices use the new content.
        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload(['invoice' => ['items' => [['description' => 'New retainer', 'quantity' => 2, 'unit_price' => '600']], 'due_days' => 14]]))->assertOk();
        $this->assertSame('Changed', $invoice->items()->sole()->description);
        // A second "run now" in the same second counts as a double click, so move the clock on.
        $this->travel(2)->seconds();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $second = Invoice::where('recurring_rule_id', $rule->id)->latest('id')->first();
        $this->assertSame('New retainer', $second->items()->sole()->description);
        $this->assertSame('2026-11-10', $second->due_date->toDateString());

        // Editing the source invoice changes nothing either.
        $this->assertSame('Retainer', $this->source->items()->sole()->description);
    }

    public function test_a_broken_setup_fails_the_run_with_a_reason_and_can_be_retried_after_a_fix(): void
    {
        $rule = $this->createRule();
        $config = $rule->invoice_config;
        $config['invoice']['items'] = [];
        $rule->forceFill(['invoice_config' => $config])->save();
        $this->travelTo(CarbonImmutable::parse('2026-11-01 02:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');

        $run = RecurringInvoiceRun::sole();
        $this->assertSame(RecurringRunStatus::Failed, $run->status);
        $this->assertSame('The invoice could not be made: Add at least one line item.', $run->error_message);
        $this->assertSame(0, Invoice::where('recurring_rule_id', $rule->id)->count());

        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload(['invoice' => ['items' => [['description' => 'Fixed', 'quantity' => 1, 'unit_price' => '10']]]]))->assertOk();
        $this->postJson("/api/v1/recurring-invoices/runs/{$run->id}/retry")->assertOk();
        $this->assertSame(RecurringRunStatus::Succeeded, $run->fresh()->status);
        $this->assertSame('2026-11-01', Invoice::where('recurring_rule_id', $rule->id)->sole()->invoice_date->toDateString());
        $this->postJson("/api/v1/recurring-invoices/runs/{$run->id}/retry")->assertUnprocessable();
    }

    public function test_sends_automatically_when_asked_and_notes_when_it_cannot(): void
    {
        Mail::fake();
        $rule = $this->createRule(['auto_send' => true]);
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");

        $run = RecurringInvoiceRun::sole();
        $this->assertSame(EmailDeliveryStatus::Sent, $run->emailDelivery->status);
        $this->assertSame('sent', $run->invoice->status->value);
        Mail::assertSent(InvoiceMail::class, fn (InvoiceMail $mail): bool => $mail->hasTo('ada@acme.test'));

        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload(['auto_send' => true, 'invoice' => ['recipient_details' => ['name' => 'No Email Ltd']]]))->assertOk();
        $this->travel(2)->seconds();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $second = RecurringInvoiceRun::latest('id')->first();
        $this->assertSame(RecurringRunStatus::Succeeded, $second->status);
        $this->assertSame('Invoice made, but not emailed: it has no recipient email address.', $second->note);
    }

    public function test_contact_and_template_changes_are_copied_only_when_asked(): void
    {
        $contact = Contact::factory()->for($this->user)->withEmail('grace@navy.test')->create(['first_name' => 'Grace', 'last_name' => 'Hopper', 'display_name' => 'Grace Hopper']);
        $rule = $this->createRule();

        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload(['contact_id' => $contact->id]))->assertOk()->assertJsonPath('data.contact.display_name', 'Grace Hopper')->assertJsonPath('data.invoice.recipient_details.name', 'Ada Lovelace');
        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload(['contact_id' => $contact->id, 'refresh_recipient' => true]))->assertOk()->assertJsonPath('data.invoice.recipient_details.email', 'grace@navy.test');
    }

    public function test_duplicate_archive_and_lists(): void
    {
        $rule = $this->createRule();
        $copy = $this->postJson("/api/v1/recurring-invoices/{$rule->id}/duplicate")->assertCreated()->assertJsonPath('data.status', 'paused')->assertJsonPath('data.name', 'Monthly retainer (copy)')->json('data.id');
        $this->getJson('/api/v1/recurring-invoices')->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', $rule->id);

        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $this->deleteJson("/api/v1/recurring-invoices/{$rule->id}")->assertNoContent();
        $this->getJson('/api/v1/recurring-invoices')->assertJsonPath('data.*.id', [$copy]);
        $this->assertSame(1, Invoice::where('recurring_rule_id', $rule->id)->count());
        $this->getJson("/api/v1/recurring-invoices/{$rule->id}")->assertNotFound();
    }

    public function test_previews_a_schedule_before_saving(): void
    {
        $this->postJson('/api/v1/recurring-invoices/schedule-preview', ['recurrence_type' => 'weekly', 'time' => '10:30', 'timezone' => 'UTC', 'start_at' => '2026-10-29'])
            ->assertOk()
            ->assertJsonPath('data', ['2026-10-29T10:30:00+00:00', '2026-11-05T10:30:00+00:00', '2026-11-12T10:30:00+00:00', '2026-11-19T10:30:00+00:00', '2026-11-26T10:30:00+00:00']);
    }

    public function test_recurring_invoices_and_their_runs_are_private_to_the_account(): void
    {
        $rule = $this->createRule();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $run = RecurringInvoiceRun::sole();
        $theirContact = Contact::factory()->create();

        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/v1/recurring-invoices')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/recurring-invoices/{$rule->id}")->assertNotFound();
        $this->putJson("/api/v1/recurring-invoices/{$rule->id}", $this->payload())->assertNotFound();
        foreach (['pause', 'resume', 'cancel', 'run-now', 'duplicate'] as $action) {
            $this->postJson("/api/v1/recurring-invoices/{$rule->id}/{$action}")->assertNotFound();
        }
        $this->getJson("/api/v1/recurring-invoices/{$rule->id}/runs")->assertNotFound();
        $this->postJson("/api/v1/recurring-invoices/runs/{$run->id}/retry")->assertNotFound();
        $this->deleteJson("/api/v1/recurring-invoices/{$rule->id}")->assertNotFound();
        $this->postJson('/api/v1/recurring-invoices', $this->payload(['contact_id' => $theirContact->id]))->assertUnprocessable()->assertJsonValidationErrors(['source_invoice_id', 'contact_id']);
        $this->assertSame(RecurringRuleStatus::Active, $rule->fresh()->status);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'source_invoice_id' => $this->source->id,
            'name' => 'Monthly retainer',
            'recurrence_type' => 'monthly',
            'time' => '09:00',
            'timezone' => 'Asia/Manila',
            'start_at' => '2026-11-01',
            'auto_send' => false,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function createRule(array $overrides = []): RecurringInvoiceRule
    {
        Queue::fake();
        $id = $this->postJson('/api/v1/recurring-invoices', $this->payload($overrides))->assertCreated()->json('data.id');
        Queue::fake([]);
        $this->app->forgetInstance('queue');

        return RecurringInvoiceRule::findOrFail($id);
    }
}
