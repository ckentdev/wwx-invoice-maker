<?php

namespace App\Models;

use App\Enums\RecurrenceFrequency;
use App\Enums\RecurringRuleStatus;
use Database\Factories\RecurringInvoiceRuleFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A schedule that makes a new invoice from a saved snapshot of invoice content. Deleting it only archives it:
 * the invoices it made are separate invoices and stay.
 */
#[Fillable([
    'name',
    'contact_id',
    'template_id',
    'invoice_config',
    'recurrence_type',
    'recurrence_interval',
    'schedule_config',
    'timezone',
    'start_at',
    'end_at',
    'end_after_count',
    'auto_send',
    'requires_approval',
])]
class RecurringInvoiceRule extends Model
{
    /** @use HasFactory<RecurringInvoiceRuleFactory> */
    use HasFactory, SoftDeletes;

    public const CONFIG_VERSION = 1;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'invoice_config' => 'array',
            'schedule_config' => 'array',
            'recurrence_type' => RecurrenceFrequency::class,
            'recurrence_interval' => 'integer',
            'start_at' => 'date',
            'end_at' => 'date',
            'end_after_count' => 'integer',
            'next_run_at' => 'datetime',
            'last_run_at' => 'datetime',
            'generated_count' => 'integer',
            'auto_send' => 'boolean',
            'requires_approval' => 'boolean',
            'status' => RecurringRuleStatus::class,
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
     * @return BelongsTo<Contact, $this>
     */
    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class)->withTrashed();
    }

    /**
     * @return HasMany<RecurringInvoiceRun, $this>
     */
    public function runs(): HasMany
    {
        return $this->hasMany(RecurringInvoiceRun::class);
    }

    /**
     * @return HasOne<RecurringInvoiceRun, $this>
     */
    public function latestRun(): HasOne
    {
        return $this->hasOne(RecurringInvoiceRun::class)->latestOfMany();
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class, 'recurring_rule_id');
    }
}
