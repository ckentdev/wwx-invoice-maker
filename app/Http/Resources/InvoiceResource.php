<?php

namespace App\Http\Resources;

use App\Models\AccountSetting;
use App\Models\Asset;
use App\Models\Invoice;
use App\Support\Layout\LayoutSpec;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * A complete invoice with its line items and server-calculated totals.
 *
 * @mixin Invoice
 */
class InvoiceResource extends JsonResource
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
            'number_is_manual' => $this->number_is_manual,
            'status' => $this->status,
            'title' => $this->title,
            'invoice_date' => $this->invoice_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'currency' => $this->currency,
            'decimal_places' => $this->decimal_places,
            'formatting' => [...AccountSetting::DEFAULT_FORMATTING, ...($this->formatting ?? [])],
            'tax_mode' => $this->tax_mode,
            'invoice_discount_type' => $this->invoice_discount_type,
            'invoice_discount_value' => $this->invoice_discount_value,
            'discount_applies' => $this->discount_applies,
            'extra_charges' => $this->extra_charges ?? [],
            'sender_details' => self::senderWithLogo($this->sender_details ?? [], $this->user_id),
            'recipient_details' => $this->recipient_details ?? [],
            'reference_number' => $this->reference_number,
            'purchase_order_number' => $this->purchase_order_number,
            'payment_terms' => $this->payment_terms,
            'introduction' => $this->introduction,
            'notes' => $this->notes,
            'terms' => $this->terms,
            'payment_instructions' => $this->payment_instructions,
            'footer_text' => $this->footer_text,
            'hidden_fields' => $this->hidden_fields ?? [],
            'items' => InvoiceItemResource::collection($this->whenLoaded('items')),
            'subtotal' => $this->subtotal,
            'discount_total' => $this->discount_total,
            'tax_total' => $this->tax_total,
            'extra_charges_total' => $this->extra_charges_total,
            'grand_total' => $this->grand_total,
            'layout_config' => $this->layout_config ?? LayoutSpec::defaultLayout(),
            'template_id' => $this->template_id,
            'contact_id' => $this->contact_id,
            'duplicated_from_id' => $this->duplicated_from_id,
            'lock_version' => $this->lock_version,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }

    /**
     * Sender details plus a short-lived URL for the logo, when the owner still has that logo.
     *
     * @param  array<string, mixed>  $sender
     * @return array<string, mixed>
     */
    public static function senderWithLogo(array $sender, int $ownerId): array
    {
        $assetId = $sender['logo_asset_id'] ?? null;
        $asset = $assetId ? Asset::whereKey($assetId)->where('user_id', $ownerId)->first() : null;

        return [...$sender, 'logo_asset_id' => $asset?->id, 'logo_url' => $asset?->temporaryUrl()];
    }
}
