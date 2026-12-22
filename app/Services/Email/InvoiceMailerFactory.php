<?php

namespace App\Services\Email;

use App\Enums\EmailProvider;
use App\Enums\SmtpEncryption;
use App\Exceptions\EmailConfigurationException;
use App\Models\EmailSetting;
use App\Models\User;
use Illuminate\Support\Facades\Mail;

/**
 * Builds the mailer for a user's settings: the application's own mail service, or the user's SMTP server built
 * on the fly with their decrypted credentials (which never leave the server).
 */
class InvoiceMailerFactory
{
    public function __construct(private readonly SmtpHostGuard $guard) {}

    public function for(User $user): OutgoingMailer
    {
        $settings = $user->emailSetting ?? new EmailSetting;
        $name = $settings->from_name ?: $user->name;

        if ($settings->provider === EmailProvider::System) {
            return new OutgoingMailer(Mail::mailer(), (string) config('mail.from.address'), $name, $settings->reply_to ?: ($settings->from_email ?: $user->email));
        }

        if (! $settings->isReady()) {
            throw new EmailConfigurationException('Your SMTP settings are incomplete. Add the server, port and from address in Email settings.');
        }
        if (($problem = $this->guard->problem((string) $settings->smtp_host, (int) $settings->smtp_port)) !== null) {
            throw new EmailConfigurationException($problem);
        }

        $mailer = Mail::build([
            'transport' => 'smtp',
            'scheme' => $settings->smtp_encryption === SmtpEncryption::Ssl ? 'smtps' : 'smtp',
            'host' => $settings->smtp_host,
            'port' => $settings->smtp_port,
            'username' => $settings->smtp_username,
            'password' => $settings->smtp_password,
            'timeout' => config('invoices.email.smtp_timeout'),
        ]);

        return new OutgoingMailer($mailer, (string) $settings->from_email, $name, $settings->reply_to);
    }
}
