<?php

namespace App\Models;

use App\Enums\EmailDeliveryStatus;
use App\Enums\EmailSource;
use App\Enums\InvoiceStatus;
use Database\Factories\InvoiceEmailDeliveryFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One email of an invoice and what became of it. Its status is separate from the invoice's own status.
 */
#[Fillable(['recipient_email', 'cc', 'bcc', 'subject', 'subject_template', 'rendered_body', 'body_template', 'attach_pdf', 'scheduled_at', 'template_id', 'source', 'idempotency_key'])]
class InvoiceEmailDelivery extends Model
{
    /** @use HasFactory<InvoiceEmailDeliveryFactory> */
    use HasFactory;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => EmailDeliveryStatus::class,
            'source' => EmailSource::class,
            'invoice_status_before' => InvoiceStatus::class,
            'cc' => 'array',
            'bcc' => 'array',
            'attach_pdf' => 'boolean',
            'scheduled_at' => 'datetime',
            'queued_at' => 'datetime',
            'sending_at' => 'datetime',
            'sent_at' => 'datetime',
            'delivered_at' => 'datetime',
            'failed_at' => 'datetime',
            'canceled_at' => 'datetime',
            'attempt_count' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * The invoice, even if it has since been deleted.
     *
     * @return BelongsTo<Invoice, $this>
     */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class)->withTrashed();
    }
}
