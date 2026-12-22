<?php

namespace App\Models;

use Database\Factories\InvoiceEmailTemplateFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The subject and message of an invoice email, with {{placeholders}}. Separate from the PDF invoice templates.
 */
#[Fillable(['name', 'subject', 'body', 'is_default'])]
class InvoiceEmailTemplate extends Model
{
    /** @use HasFactory<InvoiceEmailTemplateFactory> */
    use HasFactory;

    public const STANDARD_NAME = 'Standard';

    public const STANDARD_SUBJECT = 'Invoice {{invoice_number}} from {{sender_name}}';

    public const STANDARD_BODY = "Hello {{recipient_name}},\n\n"
        ."Please find attached invoice {{invoice_number}} for {{invoice_total}}, dated {{invoice_date}}.\n\n"
        ."Payment is due on {{due_date}}.\n\n"
        ."Please contact us if you have any questions.\n\n"
        ."Thank you,\n\n"
        .'{{sender_name}}';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
