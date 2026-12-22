<?php

namespace App\Models;

use App\Enums\AutomationEventType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One outcome in the automation history: an invoice generated or not, a review requested or answered, an
 * automated email scheduled, sent or failed. Written only through AutomationLog; never edited.
 */
class AutomationEvent extends Model
{
    public const UPDATED_AT = null;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => AutomationEventType::class,
            'metadata' => 'array',
        ];
    }

    /**
     * @return BelongsTo<RecurringInvoiceRule, $this>
     */
    public function rule(): BelongsTo
    {
        return $this->belongsTo(RecurringInvoiceRule::class, 'recurring_invoice_rule_id')->withTrashed();
    }

    /**
     * @return BelongsTo<Invoice, $this>
     */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class)->withTrashed();
    }

    /**
     * @return BelongsTo<InvoiceEmailDelivery, $this>
     */
    public function emailDelivery(): BelongsTo
    {
        return $this->belongsTo(InvoiceEmailDelivery::class, 'email_delivery_id');
    }
}
