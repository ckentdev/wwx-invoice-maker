<?php

namespace App\Http\Resources;

use App\Models\InvoiceTemplate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InvoiceTemplate
 */
class InvoiceTemplateResource extends JsonResource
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
            'description' => $this->description,
            'is_system' => $this->is_system,
            'system_key' => $this->system_key,
            'based_on' => $this->based_on,
            'layout_config' => $this->layout_config,
            'updated_at' => $this->updated_at,
        ];
    }
}
