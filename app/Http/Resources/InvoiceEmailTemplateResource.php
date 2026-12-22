<?php

namespace App\Http\Resources;

use App\Models\InvoiceEmailTemplate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InvoiceEmailTemplate
 */
class InvoiceEmailTemplateResource extends JsonResource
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
            'name' => $this->name,
            'subject' => $this->subject,
            'body' => $this->body,
            'is_default' => $this->is_default,
            'is_standard' => $this->subject === InvoiceEmailTemplate::STANDARD_SUBJECT && $this->body === InvoiceEmailTemplate::STANDARD_BODY,
            'updated_at' => $this->updated_at,
        ];
    }
}
