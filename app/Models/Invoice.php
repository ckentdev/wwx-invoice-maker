<?php

namespace App\Models;

use App\Enums\DiscountApplies;
use App\Enums\DiscountType;
use App\Enums\InvoiceStatus;
use App\Enums\TaxMode;
use Database\Factories\InvoiceFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * An invoice's content and design. Totals, ownership, numbering flags and the lock version are set by
 * services, never mass-assigned from a request.
 */
#[Fillable([
    'invoice_number',
    'status',
    'title',
    'invoice_date',
    'due_date',
    'currency',
    'decimal_places',
    'formatting',
    'tax_mode',
    'invoice_discount_type',
    'invoice_discount_value',
    'discount_applies',
    'extra_charges',
    'sender_details',
    'recipient_details',
    'name',
    'reference_number',
    'purchase_order_number',
    'payment_terms',
    'introduction',
    'notes',
    'terms',
    'payment_instructions',
    'footer_text',
    'hidden_fields',
    'layout_config',
    'template_id',
    'contact_id',
])]
class Invoice extends Model
{
    /** @use HasFactory<InvoiceFactory> */
    use HasFactory, SoftDeletes;

    /**
     * Defaults the API returns right after creating an invoice, before the row is read back.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'draft',
        'number_is_manual' => false,
        'layout_version' => 1,
        'lock_version' => 1,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'number_is_manual' => 'boolean',
            'status' => InvoiceStatus::class,
            'invoice_date' => 'date',
            'due_date' => 'date',
            'decimal_places' => 'integer',
            'formatting' => 'array',
            'tax_mode' => TaxMode::class,
            'invoice_discount_type' => DiscountType::class,
            'invoice_discount_value' => 'decimal:4',
            'discount_applies' => DiscountApplies::class,
            'extra_charges' => 'array',
            'sender_details' => 'array',
            'recipient_details' => 'array',
            'hidden_fields' => 'array',
            'subtotal' => 'decimal:4',
            'discount_total' => 'decimal:4',
            'tax_total' => 'decimal:4',
            'extra_charges_total' => 'decimal:4',
            'grand_total' => 'decimal:4',
            'layout_config' => 'array',
            'layout_version' => 'integer',
            'lock_version' => 'integer',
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
     * @return HasMany<InvoiceItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(InvoiceItem::class)->orderBy('position')->orderBy('id');
    }

    /**
     * @return HasMany<InvoiceEmailDelivery, $this>
     */
    public function emailDeliveries(): HasMany
    {
        return $this->hasMany(InvoiceEmailDelivery::class);
    }

    /**
     * The most recent email, for showing its status in lists.
     *
     * @return HasOne<InvoiceEmailDelivery, $this>
     */
    public function latestEmailDelivery(): HasOne
    {
        return $this->hasOne(InvoiceEmailDelivery::class)->latestOfMany();
    }

    /**
     * @return HasMany<InvoiceActivityLog, $this>
     */
    public function activities(): HasMany
    {
        return $this->hasMany(InvoiceActivityLog::class);
    }

    /**
     * The contact the invoice was addressed to, even if it has since been deleted.
     *
     * @return BelongsTo<Contact, $this>
     */
    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class)->withTrashed();
    }

    /**
     * @return BelongsTo<InvoiceTemplate, $this>
     */
    public function template(): BelongsTo
    {
        return $this->belongsTo(InvoiceTemplate::class);
    }

    /**
     * @return BelongsTo<Invoice, $this>
     */
    public function duplicatedFrom(): BelongsTo
    {
        return $this->belongsTo(Invoice::class, 'duplicated_from_id');
    }
}
