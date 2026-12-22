<?php

namespace App\Http\Resources;

use App\Models\Contact;
use App\Models\ContactEmail;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Contact
 */
class ContactResource extends JsonResource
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
            'contact_type' => $this->contact_type,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'company_name' => $this->company_name,
            'display_name' => $this->display_name,
            'primary_email' => $this->primary_email,
            'emails' => $this->whenLoaded('emails', fn () => $this->emails->map(fn (ContactEmail $email): array => [
                'id' => $email->id,
                'email' => $email->email,
                'label' => $email->label,
                'is_primary' => $email->is_primary,
            ])->values()),
            'phone' => $this->phone,
            'billing_address' => array_merge(array_fill_keys(Contact::ADDRESS_KEYS, null), $this->billing_address ?? []),
            'tax_id' => $this->tax_id,
            'default_currency' => $this->default_currency,
            'default_payment_terms' => $this->default_payment_terms,
            'default_tax_settings' => $this->default_tax_settings,
            'notes' => $this->notes,
            'invoices_count' => $this->whenCounted('invoices'),
            'last_invoice_date' => $this->whenHas('invoices_max_invoice_date', fn () => $this->invoices_max_invoice_date ? substr((string) $this->invoices_max_invoice_date, 0, 10) : null),
            // What an invoice copies when this contact is chosen as its recipient.
            'recipient' => $this->recipientSnapshot(),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
