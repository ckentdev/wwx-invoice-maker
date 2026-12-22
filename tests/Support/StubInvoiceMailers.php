<?php

namespace Tests\Support;

use App\Models\User;
use App\Services\Email\InvoiceMailerFactory;
use App\Services\Email\OutgoingMailer;
use App\Services\Email\SmtpHostGuard;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Hands out the faked mailer, or fails the way a real mail server would.
 */
class StubInvoiceMailers extends InvoiceMailerFactory
{
    public int $calls = 0;

    public function __construct(private readonly ?Throwable $error = null)
    {
        parent::__construct(new SmtpHostGuard);
    }

    public function for(User $user): OutgoingMailer
    {
        $this->calls++;
        if ($this->error !== null) {
            throw $this->error;
        }

        return new OutgoingMailer(Mail::mailer(), 'billing@studio.test', 'Studio North', 'reply@studio.test');
    }
}
