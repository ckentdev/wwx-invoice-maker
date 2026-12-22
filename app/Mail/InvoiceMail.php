<?php

namespace App\Mail;

use Illuminate\Mail\Attachment;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * An invoice email: the user's message (already filled in, plain text) with a summary of the invoice and, when
 * asked for, the PDF attached from memory (no temporary file to clean up).
 */
class InvoiceMail extends Mailable
{
    /**
     * @param  array<string, string>  $summary  label => value
     * @param  list<string>  $ccAddresses
     * @param  list<string>  $bccAddresses
     */
    public function __construct(
        private readonly string $fromEmail,
        private readonly string $fromName,
        private readonly ?string $replyToEmail,
        private readonly string $subjectLine,
        private readonly string $messageText,
        private readonly array $summary,
        private readonly array $ccAddresses = [],
        private readonly array $bccAddresses = [],
        private readonly ?string $pdf = null,
        private readonly string $pdfName = 'invoice.pdf',
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            from: new Address($this->fromEmail, $this->fromName),
            replyTo: $this->replyToEmail ? [new Address($this->replyToEmail)] : [],
            cc: $this->ccAddresses,
            bcc: $this->bccAddresses,
            subject: $this->subjectLine,
        );
    }

    public function content(): Content
    {
        $paragraphs = array_values(array_filter(array_map('trim', preg_split('/\R{2,}/', $this->messageText) ?: []), fn (string $text): bool => $text !== ''));

        return new Content(
            view: 'mail.invoice',
            text: 'mail.invoice-text',
            with: ['paragraphs' => $paragraphs, 'messageText' => $this->messageText, 'summary' => $this->summary, 'senderName' => $this->fromName],
        );
    }

    /**
     * @return list<Attachment>
     */
    public function attachments(): array
    {
        if ($this->pdf === null) {
            return [];
        }
        $pdf = $this->pdf;

        return [Attachment::fromData(fn (): string => $pdf, $this->pdfName)->withMime('application/pdf')];
    }
}
