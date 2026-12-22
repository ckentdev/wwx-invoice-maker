<?php

namespace App\Http\Resources;

use App\Models\InvoiceActivityLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InvoiceActivityLog
 */
class InvoiceActivityResource extends JsonResource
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
            'event_type' => $this->event_type,
            'description' => $this->description,
            'metadata' => $this->metadata ?? (object) [],
            'created_at' => $this->created_at,
        ];
    }
}
