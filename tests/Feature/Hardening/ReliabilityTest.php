<?php

namespace Tests\Feature\Hardening;

use App\Contracts\PdfRenderer;
use App\Enums\EmailDeliveryStatus;
use App\Enums\InvoiceStatus;
use App\Enums\RecurringRunStatus;
use App\Jobs\GenerateRecurringInvoice;
use App\Jobs\SendInvoiceEmail;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\InvoiceEmailTemplate;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Models\User;
use App\Notifications\AutomationAlert;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\InvoiceActivity;
use App\Services\Pdf\InvoicePdf;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\Support\FakePdfRenderer;
use Tests\Support\StubInvoiceMailers;
use Tests\TestCase;

/**
 * Production hardening: what happens when jobs are lost, duplicated, killed or tampered with, and when schedules
 * cross time zones and daylight saving changes.
 */
class ReliabilityTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(CarbonImmutable::parse('2026-10-27 08:00:00', 'UTC'));
        $this->user = User::factory()->create(['name' => 'Studio North']);
        Sanctum::actingAs($this->user);
        $this->app->instance(PdfRenderer::class, new FakePdfRenderer);
    }

    public function test_a_tampered_rule_cannot_use_another_accounts_contact_or_template(): void
    {
        $stranger = User::factory()->create();
        $theirContact = Contact::factory()->for($stranger)->create();
        $rule = RecurringInvoiceRule::factory()->for($this->user)->create();
        $config = $rule->invoice_config;
        $config['invoice']['contact_id'] = $theirContact->id;
        $rule->forceFill(['invoice_config' => $config])->save();

        $run = $this->makeRun($rule);
        $this->handle(new GenerateRecurringInvoice($run->id));

        $this->assertSame(RecurringRunStatus::Failed, $run->fresh()->status);
        $this->assertStringContainsString('could not be made', $run->fresh()->error_message);
        $this->assertSame(0, Invoice::where('recurring_rule_id', $rule->id)->count());
    }

    public function test_an_email_another_attempt_is_still_sending_is_left_alone_and_an_abandoned_one_is_not_resent(): void
    {
        Mail::fake();
        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers);
        $delivery = $this->delivery(['status' => EmailDeliveryStatus::Sending, 'sending_at' => now()->subSeconds(30), 'attempt_count' => 1]);

        // A duplicate attempt while the first is mid-send (e.g. handed out again by the queue).
        $this->sendJob($delivery);
        $this->assertSame(EmailDeliveryStatus::Sending, $delivery->fresh()->status);

        // Long after the job timeout, the first attempt is known to have died: never sent again automatically.
        $this->travel(SendInvoiceEmail::SENDING_GRACE_SECONDS + 10)->seconds();
        $this->sendJob($delivery);
        $this->assertSame(EmailDeliveryStatus::Failed, $delivery->fresh()->status);
        $this->assertStringContainsString('not known whether the email went out', $delivery->fresh()->last_error);
        Mail::assertNothingSent();
    }

    public function test_the_queue_waits_longer_than_the_slowest_job_before_handing_it_out_again(): void
    {
        $this->assertGreaterThan(SendInvoiceEmail::SENDING_GRACE_SECONDS, (int) config('queue.connections.database.retry_after'));
        $this->assertGreaterThan((new SendInvoiceEmail(1))->timeout, SendInvoiceEmail::SENDING_GRACE_SECONDS);
        $this->assertGreaterThan((new GenerateRecurringInvoice(1))->timeout, (int) config('queue.connections.database.retry_after'));
    }

    public function test_recovery_requeues_lost_work_once_and_fails_abandoned_sends(): void
    {
        Notification::fake();
        Queue::fake();
        $rule = RecurringInvoiceRule::factory()->for($this->user)->create();
        $lostRun = $this->makeRun($rule);
        $lostEmail = $this->delivery(['status' => EmailDeliveryStatus::Queued, 'queued_at' => now()]);
        $retrying = $this->delivery(['status' => EmailDeliveryStatus::Queued, 'queued_at' => now(), 'attempt_count' => 1, 'idempotency_key' => 'retrying-1']);
        $abandoned = $this->delivery(['status' => EmailDeliveryStatus::Sending, 'sending_at' => now(), 'attempt_count' => 1, 'idempotency_key' => 'abandoned-1']);

        // Nothing is touched while it is still fresh.
        $this->artisan('automations:recover')->assertSuccessful();
        Queue::assertNothingPushed();

        $this->travel(40)->minutes();
        $this->artisan('automations:recover')->assertSuccessful();
        Queue::assertPushed(GenerateRecurringInvoice::class, fn (GenerateRecurringInvoice $job): bool => $job->runId === $lostRun->id);
        Queue::assertPushed(SendInvoiceEmail::class, 1);
        Queue::assertPushed(SendInvoiceEmail::class, fn (SendInvoiceEmail $job): bool => $job->deliveryId === $lostEmail->id);
        $this->assertSame(EmailDeliveryStatus::Queued, $retrying->fresh()->status);
        $this->assertSame(EmailDeliveryStatus::Failed, $abandoned->fresh()->status);
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->title === 'An email may not have been sent');

        // A second pass right after does not queue them again.
        $this->artisan('automations:recover')->assertSuccessful();
        Queue::assertPushed(GenerateRecurringInvoice::class, 1);
        Queue::assertPushed(SendInvoiceEmail::class, 1);
    }

    public function test_when_the_queue_gives_up_a_run_fails_with_a_way_to_retry_and_the_user_is_told(): void
    {
        Notification::fake();
        $rule = RecurringInvoiceRule::factory()->for($this->user)->create(['name' => 'Hosting']);
        $run = $this->makeRun($rule);
        $run->forceFill(['status' => RecurringRunStatus::Running, 'attempt_count' => 3])->save();

        (new GenerateRecurringInvoice($run->id))->failed(new RuntimeException('Worker timed out'));

        $this->assertSame(RecurringRunStatus::Failed, $run->fresh()->status);
        $this->getJson("/api/v1/recurring-invoices/{$rule->id}/runs")->assertJsonPath('data.0.can_retry', true);
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->url === "/automations/recurring/{$rule->id}");
    }

    public function test_when_the_queue_gives_up_mid_send_a_scheduled_invoice_is_restored_and_the_user_is_told(): void
    {
        Notification::fake();
        $delivery = $this->delivery(['status' => EmailDeliveryStatus::Sending, 'sending_at' => now(), 'scheduled_at' => now()->subMinute(), 'invoice_status_before' => InvoiceStatus::Finalized]);
        Invoice::whereKey($delivery->invoice_id)->update(['status' => InvoiceStatus::Scheduled->value]);

        (new SendInvoiceEmail($delivery->id))->failed(new RuntimeException('Worker killed'));

        $this->assertSame(EmailDeliveryStatus::Failed, $delivery->fresh()->status);
        $this->assertStringContainsString('not known whether the email went out', $delivery->fresh()->last_error);
        $this->assertSame(InvoiceStatus::Finalized, Invoice::find($delivery->invoice_id)->status);
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->kind === 'failure');
    }

    public function test_a_new_york_schedule_keeps_9am_local_across_the_end_of_daylight_saving(): void
    {
        Queue::fake();
        $id = $this->postJson('/api/v1/recurring-invoices', [
            'source_invoice_id' => Invoice::factory()->for($this->user)->hasItems(1)->create(['recipient_details' => ['name' => 'Ada']])->id,
            'name' => 'Weekly',
            'recurrence_type' => 'weekly',
            'time' => '09:00',
            'timezone' => 'America/New_York',
            'start_at' => '2026-10-30',
            'auto_send' => false,
        ])->assertCreated()->json('data.id');
        Queue::fake([]);
        $this->app->forgetInstance('queue');

        // 30 October is still daylight time (UTC−4): 13:00 UTC.
        $this->travelTo(CarbonImmutable::parse('2026-10-30 13:00:30', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        // 6 November is standard time (UTC−5): 14:00 UTC, so nothing is due at 13:00 UTC.
        $this->travelTo(CarbonImmutable::parse('2026-11-06 13:00:30', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');
        $this->assertSame(1, Invoice::where('recurring_rule_id', $id)->count());
        $this->travelTo(CarbonImmutable::parse('2026-11-06 14:00:30', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');

        $this->assertSame(['2026-10-30', '2026-11-06'], Invoice::where('recurring_rule_id', $id)->orderBy('id')->get()->map(fn (Invoice $invoice): string => $invoice->invoice_date->toDateString())->all());
        $this->assertSame('2026-11-13 14:00:00', RecurringInvoiceRule::find($id)->next_run_at->utc()->toDateTimeString());
    }

    public function test_an_invoice_made_ahead_of_utc_is_dated_by_the_local_calendar(): void
    {
        Queue::fake();
        $id = $this->postJson('/api/v1/recurring-invoices', [
            'source_invoice_id' => Invoice::factory()->for($this->user)->hasItems(1)->create(['recipient_details' => ['name' => 'Ada']])->id,
            'name' => 'Kiribati',
            'recurrence_type' => 'monthly',
            'time' => '06:00',
            'timezone' => 'Pacific/Kiritimati',
            'start_at' => '2026-11-01',
            'auto_send' => false,
        ])->assertCreated()->json('data.id');
        Queue::fake([]);
        $this->app->forgetInstance('queue');

        // 06:00 on 1 November at UTC+14 is 16:00 on 31 October in UTC.
        $this->travelTo(CarbonImmutable::parse('2026-10-31 16:00:30', 'UTC'));
        $this->artisan('recurring-invoices:dispatch');

        $this->assertSame('2026-11-01', Invoice::where('recurring_rule_id', $id)->sole()->invoice_date->toDateString());
    }

    public function test_the_health_command_fails_until_the_scheduler_has_run(): void
    {
        $this->artisan('automations:health')->assertFailed();
        $this->artisan('invoice-emails:dispatch-scheduled');
        $this->artisan('automations:health')->assertSuccessful();
        $this->artisan('automations:health --json')->expectsOutputToContain('"healthy": true')->assertSuccessful();
        $this->travel(10)->minutes();
        $this->artisan('automations:health')->assertFailed();
    }

    private function makeRun(RecurringInvoiceRule $rule): RecurringInvoiceRun
    {
        $run = new RecurringInvoiceRun;
        $run->forceFill([
            'recurring_invoice_rule_id' => $rule->id,
            'user_id' => $rule->user_id,
            'scheduled_for' => now(),
            'kind' => 'manual',
            'status' => RecurringRunStatus::Pending,
            'idempotency_key' => "rule:{$rule->id}:".now()->timestamp,
        ])->save();

        return $run;
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function delivery(array $state): InvoiceEmailDelivery
    {
        $invoice = Invoice::factory()->for($this->user)->hasItems(1)->create(['status' => InvoiceStatus::Finalized]);
        $delivery = InvoiceEmailDelivery::factory()->for($invoice)->create([
            'user_id' => $this->user->id,
            'subject' => 'Invoice',
            'rendered_body' => InvoiceEmailTemplate::STANDARD_BODY,
            'idempotency_key' => $state['idempotency_key'] ?? 'hardening-'.$invoice->id,
        ]);
        unset($state['idempotency_key']);
        $delivery->forceFill($state)->save();

        return $delivery;
    }

    private function handle(GenerateRecurringInvoice $job): void
    {
        app()->call([$job->withFakeQueueInteractions(), 'handle']);
    }

    private function sendJob(InvoiceEmailDelivery $delivery): void
    {
        (new SendInvoiceEmail($delivery->id))->withFakeQueueInteractions()->handle(app(InvoicePdf::class), app(InvoiceMailerFactory::class), app(InvoiceActivity::class));
    }
}
