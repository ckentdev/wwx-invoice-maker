<?php

namespace App\Models;

use App\Enums\ApprovalStatus;
use App\Enums\RecurringRunStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One occurrence of a recurring invoice and what happened: the invoice it made, or why it failed or was skipped.
 * Created and changed only by RecurringInvoicePlanner and GenerateRecurringInvoice.
 */
class RecurringInvoiceRun extends Model
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'scheduled_for' => 'datetime',
            'status' => RecurringRunStatus::class,
            'approval_status' => ApprovalStatus::class,
            'approved_at' => 'datetime',
            'attempt_count' => 'integer',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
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
