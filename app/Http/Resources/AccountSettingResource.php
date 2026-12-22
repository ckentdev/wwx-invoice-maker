<?php

namespace App\Http\Resources;

use App\Models\AccountSetting;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AccountSetting
 */
class AccountSettingResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'default_currency' => $this->default_currency,
            'default_decimal_places' => $this->default_decimal_places,
            'default_tax_mode' => $this->default_tax_mode,
            'default_tax_rate' => $this->default_tax_rate,
            'payment_terms_days' => $this->payment_terms_days,
            'default_payment_terms' => $this->default_payment_terms,
            'formatting' => $this->resolvedFormatting(),
            'sender_details' => InvoiceResource::senderWithLogo($this->sender_details ?? [], $this->user_id),
            'default_notes' => $this->default_notes,
            'default_terms' => $this->default_terms,
            'default_payment_instructions' => $this->default_payment_instructions,
            'default_footer_text' => $this->default_footer_text,
            'duplicate_invoice_date' => $this->duplicate_invoice_date,
            'duplicate_due_date' => $this->duplicate_due_date,
        ];
    }
}
