<?php

namespace App\Http\Resources;

use App\Models\Invoice;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * One row of the invoice list.
 *
 * @mixin Invoice
 */
class InvoiceSummaryResource extends JsonResource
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
            'invoice_number' => $this->invoice_number,
            'name' => $this->name,
            'status' => $this->status,
            'client_name' => $this->client_name,
            'contact_id' => $this->contact_id,
            // The latest email's own status, kept apart from the invoice's status.
            'latest_email' => $this->whenLoaded('latestEmailDelivery', fn (): ?array => $this->latestEmailDelivery ? [
                'status' => $this->latestEmailDelivery->status,
                'recipient_email' => $this->latestEmailDelivery->recipient_email,
                'at' => $this->latestEmailDelivery->sent_at ?? $this->latestEmailDelivery->failed_at ?? $this->latestEmailDelivery->queued_at,
            ] : null),
            'invoice_date' => $this->invoice_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'currency' => $this->currency,
            'decimal_places' => $this->decimal_places,
            'formatting' => $this->formatting,
            'grand_total' => $this->grand_total,
            'updated_at' => $this->updated_at,
        ];
    }
}
