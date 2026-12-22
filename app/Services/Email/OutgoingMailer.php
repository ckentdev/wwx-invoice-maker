<?php

namespace App\Services\Email;

use Illuminate\Contracts\Mail\Mailer;

/**
 * A mailer ready to send one user's invoice emails, with the sender identity to use.
 */
final readonly class OutgoingMailer
{
    public function __construct(
        public Mailer $mailer,
        public string $fromEmail,
        public string $fromName,
        public ?string $replyTo,
    ) {}
}
