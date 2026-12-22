<?php

namespace App\Http\Resources;

use App\Models\AutomationEvent;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AutomationEvent
 */
class AutomationEventResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'outcome' => $this->outcome,
            'message' => $this->message,
            'rule' => $this->rule ? ['id' => $this->rule->id, 'name' => $this->rule->name, 'deleted' => $this->rule->trashed()] : null,
            'invoice' => $this->invoice ? ['id' => $this->invoice->id, 'invoice_number' => $this->invoice->invoice_number, 'deleted' => $this->invoice->trashed()] : null,
            'email' => $this->emailDelivery ? ['id' => $this->emailDelivery->id, 'status' => $this->emailDelivery->status, 'recipient_email' => $this->emailDelivery->recipient_email] : null,
            'created_at' => $this->created_at,
        ];
    }
}
