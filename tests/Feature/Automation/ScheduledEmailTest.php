<?php

namespace Tests\Feature\Automation;

use App\Contracts\PdfRenderer;
use App\Enums\AutomationEventType;
use App\Enums\EmailDeliveryStatus;
use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Jobs\SendInvoiceEmail;
use App\Mail\InvoiceMail;
use App\Models\AutomationEvent;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use App\Notifications\AutomationAlert;
use App\Services\Email\InvoiceMailerFactory;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\Mailer\Exception\UnexpectedResponseException;
use Tests\Support\FakePdfRenderer;
use Tests\Support\StubInvoiceMailers;
use Tests\TestCase;

class ScheduledEmailTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Invoice $invoice;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(CarbonImmutable::parse('2026-10-27 08:00:00', 'UTC'));
        $this->user = User::factory()->create(['name' => 'Studio North']);
        Sanctum::actingAs($this->user);
        $this->invoice = Invoice::findOrFail($this->postJson('/api/v1/invoices', [
            'invoice_number' => 'INV-90',
            'invoice_date' => '2026-10-27',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'status' => 'finalized',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'items' => [['description' => 'Design', 'quantity' => 1, 'unit_price' => '100']],
        ])->assertCreated()->json('data.id'));
        $this->app->instance(PdfRenderer::class, new FakePdfRenderer);
    }

    public function test_schedules_an_email_and_marks_the_invoice_scheduled_until_it_goes_out(): void
    {
        Queue::fake();

        $response = $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00+08:00']))->assertCreated();

        $response->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.can_edit', true)
            ->assertJsonPath('data.subject_template', InvoiceEmailTemplate::STANDARD_SUBJECT);
        $this->assertSame('2026-10-28 01:00:00', InvoiceEmailDelivery::sole()->scheduled_at->utc()->toDateTimeString());
        $this->assertSame(InvoiceStatus::Scheduled, $this->invoice->fresh()->status);
        $this->assertSame([InvoiceActivityType::EmailScheduled, InvoiceActivityType::StatusChanged], $this->invoice->activities()->orderBy('id')->get()->pluck('event_type')->slice(-2)->values()->all());
        Queue::assertNothingPushed();

        // The same request again is the same email.
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00+08:00']))->assertOk();
        $this->assertSame(1, InvoiceEmailDelivery::count());
    }

    public function test_refuses_times_in_the_past_or_more_than_a_year_ahead(): void
    {
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-27T07:00:00Z']))
            ->assertUnprocessable()->assertJsonValidationErrors(['send_at' => 'Choose a time in the future.']);
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2027-12-01T07:00:00Z']))
            ->assertUnprocessable()->assertJsonValidationErrors(['send_at' => 'Choose a time within the next year.']);
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => null]))->assertJsonValidationErrors('send_at');
    }

    public function test_the_dispatcher_sends_it_once_at_its_time_with_the_invoice_as_it_is_then(): void
    {
        Mail::fake();
        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers);
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-27T10:00:00Z']))->assertCreated();

        $this->artisan('invoice-emails:dispatch-scheduled')->assertSuccessful();
        Mail::assertNothingSent();

        // The invoice changes before the email goes out; the email carries the new total.
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", [...$this->invoiceContent(), 'items' => [['description' => 'Design', 'quantity' => 3, 'unit_price' => '100']]])->assertOk();

        $this->travelTo(CarbonImmutable::parse('2026-10-27 10:00:30', 'UTC'));
        $this->artisan('invoice-emails:dispatch-scheduled')->assertSuccessful();
        $this->artisan('invoice-emails:dispatch-scheduled')->assertSuccessful();

        Mail::assertSentCount(1);
        Mail::assertSent(InvoiceMail::class, fn (InvoiceMail $mail): bool => str_contains($mail->render(), '$300.00'));
        $delivery = InvoiceEmailDelivery::sole();
        $this->assertSame(EmailDeliveryStatus::Sent, $delivery->status);
        $this->assertStringContainsString('$300.00', $delivery->rendered_body);
        $this->assertSame(InvoiceStatus::Sent, $this->invoice->fresh()->status);
        $this->assertTrue(AutomationEvent::where('type', AutomationEventType::EmailSent)->exists());
    }

    public function test_a_scheduled_email_can_be_changed_or_sent_early_until_it_goes_out(): void
    {
        Queue::fake();
        $id = $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z']))->json('data.id');

        $this->putJson("/api/v1/invoice-email-deliveries/{$id}", [
            'to' => 'billing@acme.test',
            'cc' => [],
            'bcc' => [],
            'subject' => 'Your invoice {{invoice_number}}',
            'body' => 'Hi {{recipient_name}}',
            'attach_pdf' => false,
            'send_at' => '2026-10-29T09:00:00Z',
        ])->assertOk()
            ->assertJsonPath('data.recipient_email', 'billing@acme.test')
            ->assertJsonPath('data.subject', 'Your invoice INV-90')
            ->assertJsonPath('data.attach_pdf', false);
        $this->assertSame('2026-10-29 09:00:00', InvoiceEmailDelivery::find($id)->scheduled_at->utc()->toDateTimeString());
        $this->putJson("/api/v1/invoice-email-deliveries/{$id}", ['to' => 'x@acme.test', 'subject' => '{{unknown}}', 'body' => 'x', 'attach_pdf' => true, 'send_at' => '2026-10-29T09:00:00Z'])->assertJsonValidationErrors('subject');

        $this->postJson("/api/v1/invoice-email-deliveries/{$id}/send-now")->assertOk()->assertJsonPath('data.status', 'queued');
        Queue::assertPushed(SendInvoiceEmail::class, 1);

        // Once on its way it can no longer be changed or sent early again.
        $this->putJson("/api/v1/invoice-email-deliveries/{$id}", [...$this->payload(), 'send_at' => '2026-10-29T09:00:00Z'])->assertUnprocessable();
        $this->postJson("/api/v1/invoice-email-deliveries/{$id}/send-now")->assertUnprocessable();
        Queue::assertPushed(SendInvoiceEmail::class, 1);
    }

    public function test_canceling_returns_the_invoice_to_its_status_and_canceling_the_invoice_cancels_its_emails(): void
    {
        Queue::fake();
        $id = $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z']))->json('data.id');
        $this->postJson("/api/v1/invoice-email-deliveries/{$id}/cancel")->assertOk()->assertJsonPath('data.status', 'canceled');
        $this->assertSame(InvoiceStatus::Finalized, $this->invoice->fresh()->status);

        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z', 'idempotency_key' => 'second-email-key']))->assertCreated();
        $this->assertSame(InvoiceStatus::Scheduled, $this->invoice->fresh()->status);
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", [...$this->invoiceContent(), 'status' => 'canceled'])->assertOk();

        $this->assertSame(EmailDeliveryStatus::Canceled, InvoiceEmailDelivery::latest('id')->first()->status);
        $this->artisan('invoice-emails:dispatch-scheduled');
        Queue::assertNothingPushed();
    }

    public function test_an_editor_that_has_not_seen_the_schedule_keeps_the_invoice_scheduled(): void
    {
        Queue::fake();
        $content = $this->invoiceContent();
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z']))->assertCreated();

        $this->putJson("/api/v1/invoices/{$this->invoice->id}", [...$content, 'status' => 'finalized', 'notes' => 'Thanks'])->assertOk()->assertJsonPath('data.status', 'scheduled');
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", [...$this->invoiceContent(), 'status' => 'sent'])->assertJsonValidationErrors('status');
    }

    public function test_a_failed_scheduled_email_restores_the_invoice_and_tells_the_user(): void
    {
        Notification::fake();
        Mail::fake();
        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers(new UnexpectedResponseException('Expected response code "250" but got code "550", with message "550 5.1.1 User unknown".', 550)));
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-27T09:00:00Z']))->assertCreated();

        $this->travel(2)->hours();
        $this->artisan('invoice-emails:dispatch-scheduled');

        $this->assertSame(EmailDeliveryStatus::Failed, InvoiceEmailDelivery::sole()->status);
        $this->assertSame(InvoiceStatus::Finalized, $this->invoice->fresh()->status);
        $this->assertSame('failure', AutomationEvent::where('type', AutomationEventType::EmailFailed)->sole()->outcome);
        Notification::assertSentTo($this->user, AutomationAlert::class, fn (AutomationAlert $alert): bool => $alert->kind === 'failure' && $alert->url === '/emails?status=failed');
    }

    public function test_another_account_cannot_schedule_change_or_send_its_emails(): void
    {
        Queue::fake();
        $id = $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z']))->json('data.id');

        Sanctum::actingAs(User::factory()->create());
        $this->postJson("/api/v1/invoices/{$this->invoice->id}/schedule-email", $this->payload(['send_at' => '2026-10-28T09:00:00Z', 'idempotency_key' => 'intruder-key-1']))->assertNotFound();
        $this->putJson("/api/v1/invoice-email-deliveries/{$id}", [...$this->payload(), 'send_at' => '2026-10-29T09:00:00Z'])->assertNotFound();
        $this->postJson("/api/v1/invoice-email-deliveries/{$id}/send-now")->assertNotFound();
        $this->postJson("/api/v1/invoice-email-deliveries/{$id}/cancel")->assertNotFound();
        $this->assertSame(EmailDeliveryStatus::Pending, InvoiceEmailDelivery::find($id)->status);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'to' => 'ada@acme.test',
            'cc' => [],
            'bcc' => [],
            'subject' => InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => InvoiceEmailTemplate::STANDARD_BODY,
            'attach_pdf' => true,
            'idempotency_key' => 'schedule-'.$this->invoice->id.'-abcdef',
            ...$overrides,
        ];
    }

    /**
     * The invoice as the editor sends it back, with its current lock version.
     *
     * @return array<string, mixed>
     */
    private function invoiceContent(): array
    {
        $invoice = $this->getJson("/api/v1/invoices/{$this->invoice->id}")->json('data');

        return [
            'invoice_number' => $invoice['invoice_number'],
            'invoice_date' => $invoice['invoice_date'],
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'status' => $invoice['status'],
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'items' => [['description' => 'Design', 'quantity' => 1, 'unit_price' => '100']],
            'lock_version' => $invoice['lock_version'],
        ];
    }
}
