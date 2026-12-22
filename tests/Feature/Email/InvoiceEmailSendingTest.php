<?php

namespace Tests\Feature\Email;

use App\Contracts\PdfRenderer;
use App\Enums\EmailDeliveryStatus;
use App\Enums\InvoiceActivityType;
use App\Enums\InvoiceStatus;
use App\Exceptions\PdfRenderingException;
use App\Jobs\SendInvoiceEmail;
use App\Mail\InvoiceMail;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\InvoiceActivity;
use App\Services\Pdf\InvoicePdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Exception\UnexpectedResponseException;
use Tests\Support\FakePdfRenderer;
use Tests\Support\StubInvoiceMailers;
use Tests\TestCase;

class InvoiceEmailSendingTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Invoice $invoice;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create(['name' => 'Studio North']);
        Sanctum::actingAs($this->user);
        $id = $this->postJson('/api/v1/invoices', [
            'invoice_number' => 'INV-77',
            'invoice_date' => '2026-10-27',
            'due_date' => '2026-11-26',
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => 'exclusive',
            'status' => 'finalized',
            'sender_details' => ['name' => 'Studio North'],
            'recipient_details' => ['name' => 'Ada Lovelace', 'email' => 'ada@acme.test'],
            'items' => [['description' => 'Design', 'quantity' => 2, 'unit_price' => '1200', 'tax_rate' => '10']],
        ])->assertCreated()->json('data.id');
        $this->invoice = Invoice::findOrFail($id);
        $this->app->instance(PdfRenderer::class, new FakePdfRenderer);
    }

    public function test_queues_an_email_with_the_placeholders_filled_from_the_saved_invoice(): void
    {
        Queue::fake();

        $response = $this->postJson("/api/v1/invoices/{$this->invoice->id}/send", $this->payload())->assertAccepted();

        $response->assertJsonPath('data.status', 'queued')
            ->assertJsonPath('data.recipient_email', 'ada@acme.test')
            ->assertJsonPath('data.subject', 'Invoice INV-77 from Studio North')
            ->assertJsonPath('data.cc', ['accounts@acme.test']);
        $this->assertStringContainsString('Hello Ada Lovelace,', $response->json('data.rendered_body'));
        $this->assertStringContainsString('invoice INV-77 for $2,640.00, dated Oct 27, 2026.', $response->json('data.rendered_body'));
        $this->assertStringContainsString('Payment is due on Nov 26, 2026.', $response->json('data.rendered_body'));
        Queue::assertPushed(SendInvoiceEmail::class, fn (SendInvoiceEmail $job): bool => $job->deliveryId === $response->json('data.id'));
        $this->assertSame(InvoiceActivityType::EmailQueued, $this->invoice->activities()->latest('id')->first()->event_type);
    }

    public function test_the_same_idempotency_key_never_queues_a_second_email(): void
    {
        Queue::fake();
        $payload = $this->payload();

        $first = $this->postJson("/api/v1/invoices/{$this->invoice->id}/send", $payload)->assertAccepted()->json('data.id');
        $second = $this->postJson("/api/v1/invoices/{$this->invoice->id}/send", $payload)->assertOk()->json('data.id');

        $this->assertSame($first, $second);
        $this->assertSame(1, InvoiceEmailDelivery::count());
        Queue::assertPushed(SendInvoiceEmail::class, 1);
    }

    public function test_refuses_canceled_invoices_unready_settings_bad_input_and_other_accounts(): void
    {
        Queue::fake();
        $url = "/api/v1/invoices/{$this->invoice->id}/send";

        $this->postJson($url, $this->payload(['to' => 'not-an-email', 'cc' => ['x'], 'subject' => 'Hi {{secret}}']))
            ->assertUnprocessable()->assertJsonValidationErrors(['to', 'cc.0', 'subject']);
        $this->postJson($url, $this->payload(['template_id' => InvoiceEmailTemplate::factory()->create()->id]))
            ->assertUnprocessable()->assertJsonValidationErrors('template_id');

        $this->user->emailSetting()->create(['provider' => 'smtp']);
        $this->postJson($url, $this->payload())->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->user->emailSetting()->delete();

        Invoice::whereKey($this->invoice->id)->update(['status' => 'canceled']);
        $this->postJson($url, $this->payload())->assertUnprocessable()->assertJsonValidationErrors('invoice');

        $theirs = Invoice::factory()->create();
        $this->postJson("/api/v1/invoices/{$theirs->id}/send", $this->payload())->assertNotFound();
        $this->getJson("/api/v1/invoices/{$theirs->id}/email/compose")->assertNotFound();
        $this->getJson("/api/v1/invoices/{$theirs->id}/email-history")->assertNotFound();
        $this->getJson("/api/v1/invoices/{$theirs->id}/activity")->assertNotFound();
        Queue::assertNothingPushed();
    }

    public function test_sends_with_the_pdf_attached_marks_the_invoice_sent_and_logs_it(): void
    {
        Mail::fake();
        $this->useMailers(new StubInvoiceMailers);
        $delivery = $this->queued();
        $lockVersion = $this->invoice->fresh()->lock_version;

        $this->runJob($delivery);

        $delivery->refresh();
        $this->assertSame(EmailDeliveryStatus::Sent, $delivery->status);
        $this->assertNotNull($delivery->sent_at);
        $this->assertSame(1, $delivery->attempt_count);
        Mail::assertSent(InvoiceMail::class, function (InvoiceMail $mail): bool {
            $attachments = $mail->attachments();

            return $mail->hasTo('ada@acme.test') && $mail->hasCc('accounts@acme.test') && $mail->hasSubject('Invoice INV-77 from Studio North')
                && count($attachments) === 1 && $attachments[0]->as === 'INV-77.pdf';
        });

        $invoice = $this->invoice->fresh();
        $this->assertSame(InvoiceStatus::Sent, $invoice->status);
        $this->assertSame($lockVersion, $invoice->lock_version);
        $this->assertSame(
            ['created', 'email_queued', 'pdf_generated', 'email_sent', 'status_changed'],
            $invoice->activities()->orderBy('id')->pluck('event_type')->map->value->all(),
        );
    }

    public function test_sends_without_an_attachment_when_asked(): void
    {
        Mail::fake();
        $this->useMailers(new StubInvoiceMailers);
        $renderer = new FakePdfRenderer;
        $this->app->instance(PdfRenderer::class, $renderer);

        $this->runJob($this->queued(['attach_pdf' => false]));

        Mail::assertSent(InvoiceMail::class, fn (InvoiceMail $mail): bool => $mail->attachments() === []);
        $this->assertSame(0, $renderer->calls);
    }

    public function test_a_pdf_failure_fails_the_email_without_sending_it(): void
    {
        Mail::fake();
        $mailers = new StubInvoiceMailers;
        $this->useMailers($mailers);
        $this->app->instance(PdfRenderer::class, new class implements PdfRenderer
        {
            public function render(string $html, string $footerHtml, array $page): string
            {
                throw new PdfRenderingException('The PDF renderer timed out.');
            }
        });
        $delivery = $this->queued();

        $this->runJob($delivery);

        $this->assertSame(EmailDeliveryStatus::Failed, $delivery->fresh()->status);
        $this->assertSame('The invoice PDF could not be created, so the email was not sent.', $delivery->fresh()->last_error);
        Mail::assertNothingSent();
        $this->assertSame(0, $mailers->calls);
        $this->assertSame(InvoiceStatus::Finalized, $this->invoice->fresh()->status);
    }

    public function test_a_temporary_failure_is_retried_later_and_gives_up_after_the_last_attempt(): void
    {
        config(['invoices.email.max_attempts' => 2, 'invoices.email.backoff' => [30, 90]]);
        $this->useMailers(new StubInvoiceMailers(new TransportException('Connection could not be established with host "smtp.example.com:587": stream_socket_client(): timed out')));
        $delivery = $this->queued();

        $job = $this->runJob($delivery);
        $job->assertReleased(30);
        $delivery->refresh();
        $this->assertSame(EmailDeliveryStatus::Queued, $delivery->status);
        $this->assertStringStartsWith('The mail server could not be reached.', $delivery->last_error);

        $last = $this->runJob($delivery, attempt: 2);
        $last->assertNotReleased();
        $this->assertSame(EmailDeliveryStatus::Failed, $delivery->fresh()->status);
        $this->assertSame(2, $delivery->fresh()->attempt_count);
        $this->assertSame(InvoiceStatus::Finalized, $this->invoice->fresh()->status);
    }

    public function test_a_refusal_or_bad_credentials_fail_at_once_with_a_readable_reason(): void
    {
        $this->useMailers(new StubInvoiceMailers(new UnexpectedResponseException('Expected response code "250" but got code "550", with message "550 5.1.1 User unknown".', 550)));
        $refused = $this->queued();
        $this->runJob($refused)->assertNotReleased();
        $this->assertSame(EmailDeliveryStatus::Failed, $refused->fresh()->status);
        $this->assertStringContainsString('The mail server refused the email', $refused->fresh()->last_error);
        $this->assertStringContainsString('550 5.1.1 User unknown', $refused->fresh()->last_error);

        $this->useMailers(new StubInvoiceMailers(new TransportException('Failed to authenticate on SMTP server with username "me" using the following authenticators: "LOGIN". Authenticator "LOGIN" returned "Expected response code "235" but got code "535".')));
        $denied = $this->queued(['idempotency_key' => 'second-key-123']);
        $this->runJob($denied)->assertNotReleased();
        $this->assertSame('The mail server did not accept the username or password. Check your SMTP settings.', $denied->fresh()->last_error);
    }

    public function test_a_second_copy_of_the_job_does_nothing_and_an_interrupted_send_is_not_repeated(): void
    {
        Mail::fake();
        $mailers = new StubInvoiceMailers;
        $this->useMailers($mailers);

        $sent = $this->queued();
        $this->runJob($sent);
        $this->runJob($sent);
        Mail::assertSentCount(1);

        // An attempt that died mid-send leaves "sending": the outcome is unknown, so it is not sent again.
        $interrupted = $this->queued(['idempotency_key' => 'interrupted-1']);
        $interrupted->forceFill(['status' => EmailDeliveryStatus::Sending])->save();
        $this->runJob($interrupted);
        Mail::assertSentCount(1);
        $this->assertSame(EmailDeliveryStatus::Failed, $interrupted->fresh()->status);
        $this->assertStringContainsString('not known whether the email went out', $interrupted->fresh()->last_error);
    }

    public function test_only_failed_emails_can_be_retried_and_only_waiting_ones_canceled(): void
    {
        Queue::fake();
        $failed = InvoiceEmailDelivery::factory()->for($this->invoice)->failed()->create(['user_id' => $this->user->id]);
        $sent = InvoiceEmailDelivery::factory()->for($this->invoice)->create(['user_id' => $this->user->id, 'status' => EmailDeliveryStatus::Sent]);
        $queued = InvoiceEmailDelivery::factory()->for($this->invoice)->create(['user_id' => $this->user->id]);

        $this->postJson("/api/v1/invoice-email-deliveries/{$failed->id}/retry")->assertOk()->assertJsonPath('data.status', 'queued');
        Queue::assertPushed(SendInvoiceEmail::class, fn (SendInvoiceEmail $job): bool => $job->deliveryId === $failed->id);
        $this->postJson("/api/v1/invoice-email-deliveries/{$sent->id}/retry")->assertUnprocessable();

        $this->postJson("/api/v1/invoice-email-deliveries/{$queued->id}/cancel")->assertOk()->assertJsonPath('data.status', 'canceled');
        $this->postJson("/api/v1/invoice-email-deliveries/{$sent->id}/cancel")->assertUnprocessable();

        // A canceled email's job, if it still runs, sends nothing.
        Mail::fake();
        $this->useMailers(new StubInvoiceMailers);
        $this->runJob($queued);
        Mail::assertNothingSent();
        $this->assertSame(EmailDeliveryStatus::Canceled, $queued->fresh()->status);
    }

    public function test_lists_filters_and_isolates_deliveries(): void
    {
        InvoiceEmailDelivery::factory()->for($this->invoice)->failed()->create(['user_id' => $this->user->id, 'recipient_email' => 'ada@acme.test']);
        InvoiceEmailDelivery::factory()->for($this->invoice)->create(['user_id' => $this->user->id, 'recipient_email' => 'bob@globex.test', 'status' => EmailDeliveryStatus::Sent]);
        $theirs = InvoiceEmailDelivery::factory()->create();

        $this->getJson('/api/v1/invoice-email-deliveries')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.invoice.invoice_number', 'INV-77');
        $this->getJson('/api/v1/invoice-email-deliveries?status=failed')->assertJsonPath('data.*.recipient_email', ['ada@acme.test']);
        $this->getJson('/api/v1/invoice-email-deliveries?recipient=globex')->assertJsonPath('data.*.recipient_email', ['bob@globex.test']);
        $this->getJson('/api/v1/invoice-email-deliveries?invoice=77')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/invoice-email-deliveries?invoice=99')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/invoice-email-deliveries?from='.now()->addDay()->toDateString())->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/invoices/{$this->invoice->id}/email-history")->assertJsonCount(2, 'data');

        $this->getJson("/api/v1/invoice-email-deliveries/{$theirs->id}")->assertNotFound();
        $this->postJson("/api/v1/invoice-email-deliveries/{$theirs->id}/retry")->assertNotFound();
        $this->postJson("/api/v1/invoice-email-deliveries/{$theirs->id}/cancel")->assertNotFound();
    }

    public function test_compose_offers_the_invoice_and_contact_addresses_and_the_default_template(): void
    {
        $contact = $this->user->contacts()->create(['contact_type' => 'individual', 'display_name' => 'Ada']);
        $contact->emails()->createMany([['email' => 'ada@acme.test', 'is_primary' => true], ['email' => 'accounts@acme.test', 'label' => 'Accounts']]);
        Invoice::whereKey($this->invoice->id)->update(['contact_id' => $contact->id]);

        $this->getJson("/api/v1/invoices/{$this->invoice->id}/email/compose")
            ->assertOk()
            ->assertJsonPath('data.to', 'ada@acme.test')
            ->assertJsonPath('data.to_options.*.email', ['ada@acme.test', 'accounts@acme.test'])
            ->assertJsonPath('data.to_options.1.label', 'Accounts')
            ->assertJsonPath('data.template.subject', InvoiceEmailTemplate::STANDARD_SUBJECT)
            ->assertJsonPath('data.values.invoice_total', '$2,640.00')
            ->assertJsonPath('data.ready', true);
    }

    public function test_a_sent_invoice_stays_sent_when_an_older_editor_saves_and_manual_status_changes_follow_the_rules(): void
    {
        Invoice::whereKey($this->invoice->id)->update(['status' => 'sent']);
        $payload = fn (string $status): array => [
            'invoice_number' => 'INV-77', 'lock_version' => $this->invoice->fresh()->lock_version, 'status' => $status, 'invoice_date' => '2026-10-27',
            'currency' => 'USD', 'decimal_places' => 2, 'tax_mode' => 'exclusive', 'sender_details' => ['name' => 'Studio North'], 'recipient_details' => ['name' => 'Ada Lovelace'],
            'items' => [['description' => 'Design', 'quantity' => 2, 'unit_price' => '1200', 'tax_rate' => '10']],
        ];

        $this->putJson("/api/v1/invoices/{$this->invoice->id}", $payload('finalized'))->assertOk()->assertJsonPath('data.status', 'sent');
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", $payload('canceled'))->assertOk()->assertJsonPath('data.status', 'canceled');
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", $payload('finalized'))->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", $payload('draft'))->assertOk()->assertJsonPath('data.status', 'draft');
        $this->putJson("/api/v1/invoices/{$this->invoice->id}", $payload('sent'))->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->postJson('/api/v1/invoices', [...$payload('sent'), 'invoice_number' => 'NEW-1'])->assertUnprocessable()->assertJsonValidationErrors('status');

        $changes = $this->invoice->activities()->where('event_type', 'status_changed')->pluck('description')->all();
        $this->assertSame(['Status changed from Sent to Canceled', 'Status changed from Canceled to Draft'], $changes);
    }

    public function test_the_email_body_is_escaped_and_the_subject_stays_on_one_line(): void
    {
        Queue::fake();
        Invoice::whereKey($this->invoice->id)->update(['recipient_details' => ['name' => '<script>alert(1)</script>', 'email' => 'ada@acme.test']]);
        $id = $this->postJson("/api/v1/invoices/{$this->invoice->id}/send", $this->payload(['subject' => "Invoice {{invoice_number}}\r\nBcc: evil@x.test"]))->json('data.id');
        $delivery = InvoiceEmailDelivery::findOrFail($id);
        $this->assertSame('Invoice INV-77 Bcc: evil@x.test', $delivery->subject);

        $html = (new InvoiceMail('a@b.test', 'Studio', null, $delivery->subject, $delivery->rendered_body, ['Invoice' => 'INV-77']))->render();
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $html);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return [
            'to' => 'ada@acme.test',
            'cc' => ['accounts@acme.test'],
            'bcc' => [],
            'subject' => InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => InvoiceEmailTemplate::STANDARD_BODY,
            'attach_pdf' => true,
            'idempotency_key' => 'compose-'.$this->invoice->id.'-abcdef',
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function queued(array $overrides = []): InvoiceEmailDelivery
    {
        Queue::fake();
        $id = $this->postJson("/api/v1/invoices/{$this->invoice->id}/send", $this->payload($overrides))->assertAccepted()->json('data.id');

        return InvoiceEmailDelivery::findOrFail($id);
    }

    private function useMailers(InvoiceMailerFactory $mailers): void
    {
        $this->app->instance(InvoiceMailerFactory::class, $mailers);
    }

    private function runJob(InvoiceEmailDelivery $delivery, int $attempt = 1): SendInvoiceEmail
    {
        $job = (new SendInvoiceEmail($delivery->id))->withFakeQueueInteractions();
        $job->job->attempts = $attempt;
        $job->handle(app(InvoicePdf::class), app(InvoiceMailerFactory::class), app(InvoiceActivity::class));

        return $job;
    }
}
