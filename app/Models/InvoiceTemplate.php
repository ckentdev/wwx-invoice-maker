<?php

namespace App\Models;

use Database\Factories\InvoiceTemplateFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A reusable invoice design. Built-in templates (is_system) have no owner and are read-only; a custom template
 * copied from one remembers it in based_on so it can be restored.
 */
#[Fillable(['name', 'description', 'layout_config'])]
class InvoiceTemplate extends Model
{
    /** @use HasFactory<InvoiceTemplateFactory> */
    use HasFactory;

    /**
     * Defaults the API returns right after creating a template, before the row is read back.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'is_system' => false,
        'sort_order' => 0,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'layout_config' => 'array',
            'is_system' => 'boolean',
            'sort_order' => 'integer',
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
     * Built-in templates plus the given user's own.
     *
     * @param  Builder<InvoiceTemplate>  $query
     */
    #[Scope]
    protected function availableTo(Builder $query, User $user): void
    {
        $query->where(fn (Builder $query) => $query->where('is_system', true)->orWhereBelongsTo($user));
    }
}
