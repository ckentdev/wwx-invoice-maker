<?php

namespace App\Models;

use App\Enums\NumberResetPeriod;
use App\Enums\NumberSegment;
use Database\Factories\InvoiceNumberSettingFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * How a user's automatic invoice numbers look, e.g. INV-2026-0001. The running counters live in
 * {@see InvoiceNumberSequence}; start_number is where a new numbering period begins.
 */
#[Fillable(['prefix', 'separator', 'segment', 'padding_length', 'suffix', 'reset_period', 'start_number'])]
class InvoiceNumberSetting extends Model
{
    /** @use HasFactory<InvoiceNumberSettingFactory> */
    use HasFactory;

    /**
     * The model's default values for attributes.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'prefix' => 'INV',
        'separator' => '-',
        'segment' => 'year',
        'padding_length' => 4,
        'suffix' => null,
        'reset_period' => 'never',
        'start_number' => 1,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'segment' => NumberSegment::class,
            'padding_length' => 'integer',
            'reset_period' => NumberResetPeriod::class,
            'start_number' => 'integer',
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
