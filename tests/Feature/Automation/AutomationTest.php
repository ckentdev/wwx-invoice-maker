<?php

namespace Tests\Feature\Automation;

use App\Contracts\PdfRenderer;
use App\Enums\ApprovalStatus;
use App\Enums\AutomationEventType;
use App\Enums\EmailDeliveryStatus;
use App\Enums\EmailSource;
use App\Enums\InvoiceStatus;
use App\Jobs\GenerateRecurringInvoice;
use App\Models\AutomationEvent;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\User;
use App\Notifications\AutomationAlert;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FakePdfRenderer;
use Tests\TestCase;

class AutomationTest extends TestCase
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
        $this->source = Invoice::findOrFail($this->postJson('/api/v1/invoices', [
            'invoice_number' => 'SRC-1',
            'invoice_date' => '2026-10-01',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'items' => [['description' => 'Retainer', 'quantity' => 1, 'unit_price' => '1000']],
        ])->assertCreated()->json('data.id'));
    }

    public function test_an_invoice_made_for_review_waits_and_is_emailed_once_when_approved(): void
    {
        Mail::fake();
        Notification::fake();
        $rule = $this->createRule(['auto_send' => true, 'requires_approval' => true]);
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now")->assertAccepted();

        $run = RecurringInvoiceRun::sole();
        $this->assertSame(ApprovalStatus::Awaiting, $run->approval_status);
        $this->assertNull($run->email_delivery_id);
        $this->assertSame(InvoiceStatus::Draft, $run->invoice->status);
        Mail::assertNothingSent();
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->kind === 'review' && $alert->url === '/automations/sending');

        $this->getJson('/api/v1/automations/review')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.run_id', $run->id)
            ->assertJsonPath('data.0.rule.name', 'Retainer')
            ->assertJsonPath('data.0.invoice.recipient_email', 'ada@acme.test');

        $this->postJson("/api/v1/recurring-invoices/runs/{$run->id}/approve")->assertOk()->assertJsonPath('data.approval_status', 'approved');
        $this->postJson("/api/v1/recurring-invoices/runs/{$run->id}/approve")->assertUnprocessable();

        Mail::assertSentCount(1);
        $this->assertSame(EmailSource::Recurring, InvoiceEmailDelivery::sole()->source);
        $this->assertSame(InvoiceStatus::Sent, $run->invoice->fresh()->status);
        $this->getJson('/api/v1/automations/review')->assertJsonCount(0, 'data');
        $this->assertSame(
            // The email is queued when the approval commits, so it is sent after the approval is recorded.
            [AutomationEventType::InvoiceGenerated, AutomationEventType::ReviewRequested, AutomationEventType::ReviewApproved, AutomationEventType::EmailSent],
            AutomationEvent::orderBy('id')->pluck('type')->all(),
        );
    }

    public function test_an_approved_invoice_can_be_scheduled_and_a_review_can_be_dismissed(): void
    {
        Queue::fake();
        $rule = $this->createRule(['auto_send' => true, 'requires_approval' => true]);
        Queue::fake([]);
        $this->app->forgetInstance('queue');
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        $this->travel(2)->seconds();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        [$first, $second] = RecurringInvoiceRun::orderBy('id')->get()->all();

        $this->postJson("/api/v1/recurring-invoices/runs/{$first->id}/approve", ['send_at' => '2026-10-27T07:00:00Z'])->assertJsonValidationErrors('send_at');
        $this->postJson("/api/v1/recurring-invoices/runs/{$first->id}/approve", ['send_at' => '2026-10-28T09:00:00Z'])->assertOk();
        $delivery = InvoiceEmailDelivery::sole();
        $this->assertSame(EmailDeliveryStatus::Pending, $delivery->status);
        $this->assertSame(InvoiceStatus::Scheduled, $first->invoice->fresh()->status);

        $this->postJson("/api/v1/recurring-invoices/runs/{$second->id}/dismiss")->assertOk()->assertJsonPath('data.approval_status', 'dismissed');
        $this->postJson("/api/v1/recurring-invoices/runs/{$second->id}/approve")->assertUnprocessable();
        $this->assertSame(InvoiceStatus::Draft, $second->invoice->fresh()->status);
        $this->assertSame(1, InvoiceEmailDelivery::count());

        Sanctum::actingAs(User::factory()->create());
        $this->postJson("/api/v1/recurring-invoices/runs/{$first->id}/dismiss")->assertNotFound();
        $this->getJson('/api/v1/automations/review')->assertJsonCount(0, 'data');
    }

    public function test_automation_settings_have_defaults_and_are_validated(): void
    {
        $this->getJson('/api/v1/settings/automation')->assertOk()
            ->assertJsonPath('data.saved', false)
            ->assertJsonPath('data.send_on_finalize', false)
            ->assertJsonPath('data.catch_up_days', 30);

        $this->putJson('/api/v1/settings/automation', [...$this->settings(), 'timezone' => 'Mars/Base', 'catch_up_days' => 0, 'finalize_send_delay' => 2000])
            ->assertJsonValidationErrors(['timezone', 'catch_up_days', 'finalize_send_delay']);
        $this->putJson('/api/v1/settings/automation', $this->settings(['send_on_finalize' => true]))->assertOk()->assertJsonPath('data.saved', true);
        $this->putJson('/api/v1/settings/automation', $this->settings(['timezone' => 'Europe/London']))->assertOk();
        $this->assertSame('Europe/London', $this->user->automationSetting()->sole()->timezone);
    }

    public function test_finalizing_emails_the_invoice_once_after_the_chosen_delay(): void
    {
        Queue::fake();
        $this->putJson('/api/v1/settings/automation', $this->settings(['send_on_finalize' => true, 'finalize_send_delay' => 10]))->assertOk();

        // Saving a draft sends nothing.
        $this->saveSource(['notes' => 'Draft only']);
        $this->assertSame(0, InvoiceEmailDelivery::count());

        $this->saveSource(['status' => 'finalized']);
        $delivery = InvoiceEmailDelivery::sole();
        $this->assertSame(EmailSource::Finalized, $delivery->source);
        $this->assertSame(EmailDeliveryStatus::Pending, $delivery->status);
        $this->assertSame('2026-10-27 08:10:00', $delivery->scheduled_at->utc()->toDateTimeString());
        $this->assertSame(InvoiceStatus::Scheduled, $this->source->fresh()->status);

        // Canceling the email returns it to Finalized; finalizing it again never sends a second one.
        $this->postJson("/api/v1/invoice-email-deliveries/{$delivery->id}/cancel")->assertOk();
        $this->saveSource(['status' => 'draft']);
        $this->saveSource(['status' => 'finalized']);
        $this->assertSame(1, InvoiceEmailDelivery::count());
        $this->assertSame(1, AutomationEvent::where('type', AutomationEventType::EmailScheduled)->count());
    }

    public function test_finalizing_without_a_recipient_email_is_recorded_and_notified(): void
    {
        Notification::fake();
        $this->putJson('/api/v1/settings/automation', $this->settings(['send_on_finalize' => true, 'finalize_send_delay' => 0]))->assertOk();
        $this->saveSource(['status' => 'finalized', 'recipient_details' => ['name' => 'Ada Lovelace']]);

        $this->assertSame(0, InvoiceEmailDelivery::count());
        $this->assertStringContainsString('no recipient email address', AutomationEvent::where('type', AutomationEventType::EmailNotSent)->sole()->message);
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->kind === 'failure');
    }

    public function test_dates_missed_by_longer_than_the_grace_period_are_skipped_and_recorded(): void
    {
        $this->putJson('/api/v1/settings/automation', $this->settings(['catch_up_days' => 2]))->assertOk();
        $daily = $this->createRule(['recurrence_type' => 'daily', 'start_at' => '2026-10-28']);

        // Six days later: only the dates less than two days old are made (09:00 Manila is 01:00 UTC).
        $this->travelTo(CarbonImmutable::parse('2026-11-03 02:00:00', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');

        $this->assertSame(['2026-11-02', '2026-11-03'], Invoice::where('recurring_rule_id', $daily->id)->orderBy('id')->get()->map(fn (Invoice $invoice) => $invoice->invoice_date->toDateString())->all());
        $this->assertStringContainsString('missed by more than the grace period', AutomationEvent::where('type', AutomationEventType::GenerationSkipped)->sole()->message);
    }

    public function test_the_history_lists_outcomes_for_the_account_only_and_failures_are_notified(): void
    {
        Notification::fake();
        $rule = $this->createRule();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now");
        // The next run is queued, then its content breaks before it runs, so it fails.
        Queue::fake();
        $this->travel(2)->seconds();
        $this->postJson("/api/v1/recurring-invoices/{$rule->id}/run-now")->assertAccepted();
        $config = $rule->fresh()->invoice_config;
        $config['invoice']['items'] = [];
        RecurringInvoiceRule::whereKey($rule->id)->update(['invoice_config' => json_encode($config)]);
        app()->call([(new GenerateRecurringInvoice(RecurringInvoiceRun::latest('id')->value('id')))->withFakeQueueInteractions(), 'handle']);

        $this->getJson('/api/v1/automations/history')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.outcome', 'failure')
            ->assertJsonPath('data.0.rule.name', 'Retainer')
            ->assertJsonPath('data.1.type', 'invoice_generated');
        $this->getJson('/api/v1/automations/history?outcome=success')->assertJsonCount(1, 'data');
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->kind === 'failure' && $alert->url === "/automations/recurring/{$rule->id}");

        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/v1/automations/history')->assertJsonCount(0, 'data');
    }

    public function test_notifications_are_listed_and_marked_read(): void
    {
        $this->user->notify(new AutomationAlert('review', 'An invoice is ready for review', 'INV-1 waits.', '/automations/sending'));
        $this->user->notify(new AutomationAlert('failure', 'Email failed', 'It bounced.', '/emails'));

        $response = $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('unread', 2)->assertJsonCount(2, 'data');
        $this->postJson('/api/v1/notifications/'.$response->json('data.0.id').'/read')->assertNoContent();
        $this->getJson('/api/v1/notifications')->assertJsonPath('unread', 1);
        $this->postJson('/api/v1/notifications/read-all')->assertNoContent();
        $this->getJson('/api/v1/notifications')->assertJsonPath('unread', 0);

        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/v1/notifications')->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/notifications/'.$response->json('data.1.id').'/read')->assertNotFound();
    }

    public function test_the_status_shows_whether_the_scheduler_is_running(): void
    {
        $this->getJson('/api/v1/automations/status')->assertOk()->assertJsonPath('data.scheduler_running', false)->assertJsonPath('data.worker_running', null);
        $this->artisan('invoice-emails:dispatch-scheduled');
        $this->getJson('/api/v1/automations/status')->assertJsonPath('data.scheduler_running', true);
        $this->travel(5)->minutes();
        $this->getJson('/api/v1/automations/status')->assertJsonPath('data.scheduler_running', false);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function settings(array $overrides = []): array
    {
        return [
            'timezone' => 'Asia/Manila',
            'send_on_finalize' => false,
            'finalize_send_delay' => 10,
            'catch_up_days' => 30,
            'notify_review' => true,
            'notify_failures' => true,
            'notify_by_email' => false,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function createRule(array $overrides = []): RecurringInvoiceRule
    {
        Queue::fake();
        $id = $this->postJson('/api/v1/recurring-invoices', [
            'source_invoice_id' => $this->source->id,
            'name' => 'Retainer',
            'recurrence_type' => 'monthly',
            'time' => '09:00',
            'timezone' => 'Asia/Manila',
            'start_at' => '2026-11-01',
            'auto_send' => false,
            ...$overrides,
        ])->assertCreated()->json('data.id');
        Queue::fake([]);
        $this->app->forgetInstance('queue');

        return RecurringInvoiceRule::findOrFail($id);
    }

    /**
     * Save the source invoice as the editor does, with its current lock version.
     *
     * @param  array<string, mixed>  $changes
     */
    private function saveSource(array $changes): void
    {
        $invoice = $this->getJson("/api/v1/invoices/{$this->source->id}")->json('data');
        $this->putJson("/api/v1/invoices/{$this->source->id}", [
            'invoice_number' => $invoice['invoice_number'],
            'invoice_date' => $invoice['invoice_date'],
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'status' => $invoice['status'],
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'items' => [['description' => 'Retainer', 'quantity' => 1, 'unit_price' => '1000']],
            'lock_version' => $invoice['lock_version'],
            ...$changes,
        ])->assertOk();
    }
}
