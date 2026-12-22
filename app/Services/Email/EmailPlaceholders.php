<?php

namespace App\Services\Email;

use App\Models\Invoice;
use App\Support\InvoiceFormatter;

/**
 * The {{placeholders}} an invoice email may use, filled from the saved invoice. Rendering is plain text
 * substitution of known names only: nothing in a template is ever executed, unknown names are rejected when a
 * template is saved, and the email view escapes the result.
 */
final class EmailPlaceholders
{
    /** Placeholder => what it stands for. */
    public const KEYS = [
        'invoice_number' => 'Invoice number',
        'invoice_total' => 'Invoice total, formatted in its currency',
        'invoice_date' => 'Invoice date',
        'due_date' => 'Due date (or the payment terms when there is none)',
        'invoice_title' => 'Document title, e.g. Invoice',
        'sender_name' => 'Your business name',
        'recipient_name' => 'Client name',
        'recipient_company' => 'Client company',
        'payment_terms' => 'Payment terms',
    ];

    private const PATTERN = '/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/';

    private function __construct() {}

    /**
     * @return array<string, string>
     */
    public static function values(Invoice $invoice): array
    {
        $format = new InvoiceFormatter($invoice->currency, $invoice->decimal_places, $invoice->formatting ?? []);
        $sender = $invoice->sender_details ?? [];
        $recipient = $invoice->recipient_details ?? [];
        $terms = trim((string) $invoice->payment_terms);
        $dueDate = $invoice->due_date ? $format->date($invoice->due_date->toDateString()) : '';

        return [
            'invoice_number' => (string) $invoice->invoice_number,
            'invoice_total' => $format->money($invoice->grand_total),
            'invoice_date' => $format->date($invoice->invoice_date?->toDateString()),
            'due_date' => $dueDate !== '' ? $dueDate : ($terms !== '' ? $terms : 'receipt'),
            'invoice_title' => trim((string) $invoice->title) ?: 'Invoice',
            'sender_name' => trim((string) ($sender['name'] ?? '')) ?: (string) $invoice->user?->name,
            'recipient_name' => trim((string) ($recipient['name'] ?? '')) ?: (trim((string) ($recipient['company'] ?? '')) ?: 'there'),
            'recipient_company' => trim((string) ($recipient['company'] ?? '')),
            'payment_terms' => $terms,
        ];
    }

    /**
     * Example values, for previewing a template without an invoice.
     *
     * @return array<string, string>
     */
    public static function sample(string $senderName): array
    {
        return [
            'invoice_number' => 'INV-2026-0042',
            'invoice_total' => '$2,640.00',
            'invoice_date' => 'Oct 27, 2026',
            'due_date' => 'Nov 26, 2026',
            'invoice_title' => 'Invoice',
            'sender_name' => $senderName,
            'recipient_name' => 'Ada Lovelace',
            'recipient_company' => 'Acme Corporation',
            'payment_terms' => 'Net 30',
        ];
    }

    /**
     * @param  array<string, string>  $values
     */
    public static function render(string $text, array $values): string
    {
        return (string) preg_replace_callback(self::PATTERN, fn (array $match): string => $values[$match[1]] ?? $match[0], $text);
    }

    /**
     * A subject line: placeholders filled, and on one line so it cannot add mail headers.
     *
     * @param  array<string, string>  $values
     */
    public static function renderSubject(string $text, array $values): string
    {
        return trim((string) preg_replace('/[\r\n\t]+/', ' ', self::render($text, $values)));
    }

    /**
     * Placeholder names used in the text that are not supported.
     *
     * @return list<string>
     */
    public static function unknown(string $text): array
    {
        preg_match_all(self::PATTERN, $text, $matches);

        return array_values(array_unique(array_diff($matches[1], array_keys(self::KEYS))));
    }
}
