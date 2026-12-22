<?php

namespace App\Models;

use App\Enums\DuplicateDueDate;
use App\Enums\DuplicateInvoiceDate;
use App\Enums\TaxMode;
use Database\Factories\AccountSettingFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A user's defaults for new invoices: currency, tax, formatting, sender details and standard text.
 */
#[Fillable([
    'default_currency',
    'default_decimal_places',
    'default_tax_mode',
    'default_tax_rate',
    'payment_terms_days',
    'default_payment_terms',
    'formatting',
    'sender_details',
    'default_notes',
    'default_terms',
    'default_payment_instructions',
    'default_footer_text',
    'duplicate_invoice_date',
    'duplicate_due_date',
])]
class AccountSetting extends Model
{
    /** @use HasFactory<AccountSettingFactory> */
    use HasFactory;

    public const DEFAULT_FORMATTING = [
        'locale' => 'en-US',
        'currency_display' => 'symbol',
        'thousands_separator' => null,
        'decimal_separator' => null,
        'date_format' => 'medium',
    ];

    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'default_currency' => 'USD',
        'default_decimal_places' => 2,
        'default_tax_mode' => 'exclusive',
        'default_tax_rate' => '0',
        'payment_terms_days' => 30,
        'duplicate_invoice_date' => 'today',
        'duplicate_due_date' => 'recalculate',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'default_decimal_places' => 'integer',
            'default_tax_mode' => TaxMode::class,
            'default_tax_rate' => 'decimal:4',
            'payment_terms_days' => 'integer',
            'formatting' => 'array',
            'sender_details' => 'array',
            'duplicate_invoice_date' => DuplicateInvoiceDate::class,
            'duplicate_due_date' => DuplicateDueDate::class,
        ];
    }

    /**
     * The user's settings, or unsaved defaults when they have never changed them.
     */
    public static function forUser(User $user): self
    {
        return $user->accountSetting()->firstOrNew();
    }

    /**
     * @return array{locale: string, currency_display: string, thousands_separator: ?string, decimal_separator: ?string, date_format: string}
     */
    public function resolvedFormatting(): array
    {
        return [...self::DEFAULT_FORMATTING, ...($this->formatting ?? [])];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
