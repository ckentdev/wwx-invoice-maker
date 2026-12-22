<?php

namespace Tests\Feature\Email;

use App\Exceptions\EmailConfigurationException;
use App\Models\Invoice;
use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use App\Services\Email\EmailFailure;
use App\Services\Email\EmailPlaceholders;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\Email\SmtpHostGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Symfony\Component\Mailer\Exception\TransportException;
use Tests\Support\StubInvoiceMailers;
use Tests\TestCase;

class EmailSettingsAndTemplatesTest extends TestCase
{
    use RefreshDatabase;

    private const SMTP = [
        'provider' => 'smtp',
        'from_name' => 'Studio North',
        'from_email' => 'billing@studio.test',
        'reply_to' => 'hello@studio.test',
        'smtp_host' => '8.8.8.8',
        'smtp_port' => 587,
        'smtp_encryption' => 'tls',
        'smtp_username' => 'billing@studio.test',
        'smtp_password' => 'correct horse battery staple',
    ];

    public function test_new_accounts_send_through_the_application_mail_service(): void
    {
        $this->signIn();

        $this->getJson('/api/v1/settings/email')->assertOk()
            ->assertJsonPath('data.provider', 'system')
            ->assertJsonPath('data.ready', true)
            ->assertJsonPath('data.smtp_password_set', false);
    }

    public function test_the_smtp_password_is_encrypted_write_only_and_never_returned(): void
    {
        $user = $this->signIn();

        $response = $this->putJson('/api/v1/settings/email', self::SMTP)->assertOk()->assertJsonPath('data.smtp_password_set', true)->assertJsonPath('data.ready', true);
        $this->assertStringNotContainsString('correct horse', $response->getContent());
        $this->assertStringNotContainsString('correct horse', $this->getJson('/api/v1/settings/email')->getContent());
        $stored = DB::table('email_settings')->where('user_id', $user->id)->value('smtp_password');
        $this->assertNotSame('correct horse battery staple', $stored);
        $this->assertSame('correct horse battery staple', $user->fresh()->emailSetting->smtp_password);

        // Leaving the password out keeps it; clear_password removes it.
        $this->putJson('/api/v1/settings/email', [...self::SMTP, 'smtp_password' => null, 'from_name' => 'Renamed'])->assertJsonPath('data.smtp_password_set', true);
        $this->assertSame('correct horse battery staple', $user->fresh()->emailSetting->smtp_password);
        $this->putJson('/api/v1/settings/email', [...self::SMTP, 'smtp_password' => null, 'clear_password' => true])->assertJsonPath('data.smtp_password_set', false);
    }

    public function test_smtp_settings_must_be_complete_on_a_mail_port_and_not_on_a_private_network(): void
    {
        $this->signIn();

        $this->putJson('/api/v1/settings/email', ['provider' => 'smtp'])->assertUnprocessable()->assertJsonValidationErrors(['from_email', 'smtp_host', 'smtp_port', 'smtp_encryption']);
        $this->putJson('/api/v1/settings/email', [...self::SMTP, 'smtp_port' => 6379])->assertUnprocessable()->assertJsonValidationErrors('smtp_port');
        foreach (['127.0.0.1', 'localhost', '10.0.0.5', '192.168.1.10', '169.254.169.254', 'not a host!'] as $host) {
            $this->putJson('/api/v1/settings/email', [...self::SMTP, 'smtp_host' => $host])->assertUnprocessable()->assertJsonValidationErrors('smtp_host');
        }

        // Once saved, a server that now resolves to a private address is refused at send time too.
        config(['invoices.email.allow_private_smtp_hosts' => true]);
        $this->putJson('/api/v1/settings/email', [...self::SMTP, 'smtp_host' => '127.0.0.1'])->assertOk();
        config(['invoices.email.allow_private_smtp_hosts' => false]);
        $this->expectException(EmailConfigurationException::class);
        app(InvoiceMailerFactory::class)->for(User::findOrFail(auth()->id()));
    }

    public function test_the_test_email_reports_success_or_a_readable_failure(): void
    {
        Mail::fake();
        $user = $this->signIn();
        $this->putJson('/api/v1/settings/email', ['provider' => 'system', 'from_name' => 'Studio North'])->assertOk();

        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers);
        $this->postJson('/api/v1/settings/email/test', ['to' => 'me@studio.test'])->assertOk()
            ->assertJsonPath('data.ok', true)
            ->assertJsonPath('data.settings.last_test_succeeded', true);

        $this->app->instance(InvoiceMailerFactory::class, new StubInvoiceMailers(new TransportException('Connection could not be established with host "smtp.example.com:587"')));
        $this->postJson('/api/v1/settings/email/test')->assertUnprocessable()
            ->assertJsonPath('data.ok', false)
            ->assertJsonPath('data.settings.last_test_succeeded', false);
        $this->assertStringStartsWith('The mail server could not be reached.', (string) $user->fresh()->emailSetting->last_test_error);
    }

    public function test_every_account_starts_with_the_standard_template_and_can_add_its_own(): void
    {
        $this->signIn();

        $this->getJson('/api/v1/invoice-email-templates')->assertOk()
            ->assertJsonPath('data.0.name', 'Standard')
            ->assertJsonPath('data.0.is_default', true)
            ->assertJsonPath('data.0.is_standard', true)
            ->assertJsonPath('meta.placeholders.0.key', 'invoice_number');

        $id = $this->postJson('/api/v1/invoice-email-templates', ['name' => 'Friendly', 'subject' => 'Your invoice {{invoice_number}}', 'body' => 'Hi {{recipient_name}}!', 'is_default' => true])
            ->assertCreated()->assertJsonPath('data.is_default', true)->json('data.id');
        $this->getJson('/api/v1/invoice-email-templates')->assertJsonPath('data.*.name', ['Friendly', 'Standard'])->assertJsonPath('data.1.is_default', false);

        $this->postJson('/api/v1/invoice-email-templates', ['name' => 'Friendly', 'subject' => 'x', 'body' => 'y'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->putJson("/api/v1/invoice-email-templates/{$id}", ['name' => 'Friendly', 'subject' => 'Pay {{amount_owed}}', 'body' => '{{ recipient_name }} {{ hack }}'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['subject' => 'Unknown placeholder: {{amount_owed}}. Use one of the placeholders listed.', 'body']);

        $this->postJson("/api/v1/invoice-email-templates/{$id}/restore")->assertOk()->assertJsonPath('data.subject', InvoiceEmailTemplate::STANDARD_SUBJECT);
    }

    public function test_deleting_keeps_one_default_and_never_the_last_template(): void
    {
        $user = $this->signIn();
        $this->getJson('/api/v1/invoice-email-templates');
        $standard = $user->emailTemplates()->sole();
        $other = $this->postJson('/api/v1/invoice-email-templates', ['name' => 'Short', 'subject' => 'Invoice', 'body' => 'Attached.'])->json('data.id');

        $this->deleteJson("/api/v1/invoice-email-templates/{$standard->id}")->assertNoContent();
        $this->assertTrue($user->emailTemplates()->findOrFail($other)->is_default);
        $this->deleteJson("/api/v1/invoice-email-templates/{$other}")->assertUnprocessable();
    }

    public function test_templates_are_private_to_their_account(): void
    {
        $theirs = InvoiceEmailTemplate::factory()->create();
        $this->signIn();

        $this->putJson("/api/v1/invoice-email-templates/{$theirs->id}", ['name' => 'Mine', 'subject' => 'x', 'body' => 'y'])->assertNotFound();
        $this->deleteJson("/api/v1/invoice-email-templates/{$theirs->id}")->assertNotFound();
        $this->postJson("/api/v1/invoice-email-templates/{$theirs->id}/restore")->assertNotFound();
        $this->getJson('/api/v1/invoice-email-templates')->assertJsonMissing(['id' => $theirs->id]);
    }

    public function test_preview_fills_placeholders_from_an_own_invoice_or_sample_values(): void
    {
        $user = $this->signIn();
        $invoice = Invoice::factory()->for($user)->create(['invoice_number' => 'INV-5', 'recipient_details' => ['name' => 'Grace']]);
        $theirs = Invoice::factory()->create(['invoice_number' => 'SECRET-1']);

        $this->postJson('/api/v1/invoice-email-templates/preview', ['subject' => 'Invoice {{invoice_number}}', 'body' => 'Hi {{recipient_name}} {{nope}}', 'invoice_id' => $invoice->id])
            ->assertOk()
            ->assertJsonPath('data.subject', 'Invoice INV-5')
            ->assertJsonPath('data.body', 'Hi Grace {{nope}}')
            ->assertJsonPath('data.unknown', ['nope']);
        $this->postJson('/api/v1/invoice-email-templates/preview', ['subject' => 'Invoice {{invoice_number}}', 'body' => 'x', 'invoice_id' => $theirs->id])
            ->assertJsonPath('data.subject', 'Invoice INV-2026-0042');
    }

    public function test_failures_are_described_safely_and_classified_for_retrying(): void
    {
        $this->assertTrue(EmailFailure::from(new TransportException('Connection could not be established with host "x"'))->transient);
        $this->assertTrue(EmailFailure::from(new TransportException('Expected response code "250" but got code "451", with message "451 4.7.1 Try again later".'))->transient);
        $this->assertFalse(EmailFailure::from(new TransportException('Expected response code "250" but got code "552", with message "552 Message too large".'))->transient);
        $this->assertFalse(EmailFailure::from(new EmailConfigurationException('Your SMTP settings are incomplete.'))->transient);
        $unexpected = EmailFailure::from(new RuntimeException('SQLSTATE secret internals'));
        $this->assertFalse($unexpected->transient);
        $this->assertSame('The email could not be sent because of an unexpected error.', $unexpected->message);
    }

    public function test_placeholders_render_only_known_names(): void
    {
        $values = ['invoice_number' => 'INV-1', 'recipient_name' => '{{sender_name}}'];
        $this->assertSame('INV-1 / {{sender_name}} / {{unknown}}', EmailPlaceholders::render('{{invoice_number}} / {{ recipient_name }} / {{unknown}}', $values));
        $this->assertSame(['unknown', 'Other'], EmailPlaceholders::unknown('{{unknown}} {{invoice_number}} {{Other}} {{unknown}}'));
        $this->assertNull(app(SmtpHostGuard::class)->problem('8.8.8.8', 465));
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }
}
