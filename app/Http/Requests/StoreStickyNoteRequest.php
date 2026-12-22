<?php

namespace App\Http\Requests;

use App\Enums\StickyNoteColor;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreStickyNoteRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'title' => ['nullable', 'string', 'max:255'],
            'body' => ['nullable', 'string', 'max:20000'],
            'color' => ['sometimes', Rule::enum(StickyNoteColor::class)],
            'is_pinned' => ['sometimes', 'boolean'],
            'pos_x' => ['nullable', 'integer', 'between:-10000,10000'],
            'pos_y' => ['nullable', 'integer', 'between:-10000,10000'],
        ];
    }
}
