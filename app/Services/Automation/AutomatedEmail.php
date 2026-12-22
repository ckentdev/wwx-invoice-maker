<?php

namespace App\Services\Automation;

use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use App\Services\Email\EmailTemplates;

/**
 * The email an automation sends with an invoice: the account's default email template, with the PDF attached.
 */
final class AutomatedEmail
{
    /**
     * @return array{to: string, subject: string, body: string, attach_pdf: bool, template_id: int|null, idempotency_key: string}
     */
    public static function data(User $user, string $to, string $idempotencyKey): array
    {
        $template = app(EmailTemplates::class)->defaultFor($user);

        return [
            'to' => $to,
            'subject' => $template->subject ?: InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => $template->body ?: InvoiceEmailTemplate::STANDARD_BODY,
            'attach_pdf' => true,
            'template_id' => $template->id,
            'idempotency_key' => $idempotencyKey,
        ];
    }
}
