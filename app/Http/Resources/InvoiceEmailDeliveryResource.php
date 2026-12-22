<?php

namespace App\Http\Resources;

use App\Models\InvoiceEmailDelivery;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InvoiceEmailDelivery
 */
class InvoiceEmailDeliveryResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'invoice' => $this->whenLoaded('invoice', fn (): ?array => $this->invoice ? [
                'id' => $this->invoice->id,
                'invoice_number' => $this->invoice->invoice_number,
                'name' => $this->invoice->name,
                'deleted' => $this->invoice->trashed(),
            ] : null),
            'invoice_id' => $this->invoice_id,
            'recipient_email' => $this->recipient_email,
            'cc' => $this->cc ?? [],
            'bcc' => $this->bcc ?? [],
            'subject' => $this->subject,
            'rendered_body' => $this->rendered_body,
            // Scheduled emails keep their placeholders until they are sent, so they can be edited as written.
            'subject_template' => $this->subject_template,
            'body_template' => $this->body_template,
            'source' => $this->source,
            'attach_pdf' => $this->attach_pdf,
            'status' => $this->status,
            'scheduled_at' => $this->scheduled_at,
            'queued_at' => $this->queued_at,
            'sent_at' => $this->sent_at,
            'delivered_at' => $this->delivered_at,
            'failed_at' => $this->failed_at,
            'canceled_at' => $this->canceled_at,
            'attempt_count' => $this->attempt_count,
            'last_error' => $this->last_error,
            'can_retry' => $this->status->canRetry(),
            'can_cancel' => $this->status->canCancel(),
            'can_edit' => $this->status->value === 'pending',
            'created_at' => $this->created_at,
        ];
    }
}
