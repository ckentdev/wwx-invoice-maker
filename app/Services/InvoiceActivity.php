<?php

namespace App\Services;

use App\Enums\InvoiceActivityType;
use App\Models\Invoice;
use App\Models\InvoiceActivityLog;

/**
 * Writes an invoice's activity timeline. Edits close together (autosave saves often) are folded into one entry.
 */
class InvoiceActivity
{
    private const EDIT_WINDOW_MINUTES = 10;

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function log(Invoice $invoice, InvoiceActivityType $type, string $description, array $metadata = []): InvoiceActivityLog
    {
        return $invoice->activities()->create([
            'user_id' => $invoice->user_id,
            'event_type' => $type,
            'description' => mb_substr($description, 0, 500),
            'metadata' => $metadata === [] ? null : $metadata,
        ]);
    }

    /**
     * Record an edit, or refresh the latest edit entry when it is recent and nothing else happened since.
     */
    public function edited(Invoice $invoice): void
    {
        $latest = $invoice->activities()->latest('id')->first();
        if ($latest?->event_type === InvoiceActivityType::Edited && $latest->created_at->gt(now()->subMinutes(self::EDIT_WINDOW_MINUTES))) {
            $count = (int) ($latest->metadata['saves'] ?? 1) + 1;
            $latest->forceFill(['created_at' => now(), 'metadata' => ['saves' => $count]])->save();

            return;
        }

        $this->log($invoice, InvoiceActivityType::Edited, 'Invoice edited');
    }
}
