<?php

namespace App\Http\Resources;

use App\Models\RecurringInvoiceRun;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin RecurringInvoiceRun
 */
class RecurringInvoiceRunResource extends JsonResource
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
            'scheduled_for' => $this->scheduled_for,
            'kind' => $this->kind,
            'status' => $this->status,
            'invoice' => $this->invoice ? ['id' => $this->invoice->id, 'invoice_number' => $this->invoice->invoice_number, 'deleted' => $this->invoice->trashed()] : null,
            'email' => $this->emailDelivery ? ['id' => $this->emailDelivery->id, 'status' => $this->emailDelivery->status, 'recipient_email' => $this->emailDelivery->recipient_email] : null,
            'attempt_count' => $this->attempt_count,
            'started_at' => $this->started_at,
            'completed_at' => $this->completed_at,
            'error_message' => $this->error_message,
            'note' => $this->note,
            'can_retry' => $this->status->value === 'failed',
            'approval_status' => $this->approval_status,
            'approved_at' => $this->approved_at,
        ];
    }
}
