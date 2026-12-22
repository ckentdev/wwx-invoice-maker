<?php

namespace App\Models;

use App\Enums\StickyNoteColor;
use Database\Factories\StickyNoteFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['title', 'body', 'color', 'is_pinned', 'pos_x', 'pos_y'])]
class StickyNote extends Model
{
    /** @use HasFactory<StickyNoteFactory> */
    use HasFactory;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'color' => StickyNoteColor::class,
            'is_pinned' => 'boolean',
            'pos_x' => 'integer',
            'pos_y' => 'integer',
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
