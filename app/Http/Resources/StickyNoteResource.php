<?php

namespace App\Http\Resources;

use App\Models\StickyNote;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin StickyNote
 */
class StickyNoteResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'body' => $this->body,
            'color' => $this->color,
            'is_pinned' => $this->is_pinned,
            'pos_x' => $this->pos_x,
            'pos_y' => $this->pos_y,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
