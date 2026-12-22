<?php

namespace App\Http\Requests;

use App\Enums\StickyNoteColor;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class UpdateStickyNoteRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request. Returning the policy's response keeps its
     * 404 for another user's note.
     */
    public function authorize(): Response
    {
        return Gate::inspect('update', $this->route('sticky_note'));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'body' => ['sometimes', 'nullable', 'string', 'max:20000'],
            'color' => ['sometimes', Rule::enum(StickyNoteColor::class)],
            'is_pinned' => ['sometimes', 'boolean'],
            'pos_x' => ['sometimes', 'nullable', 'integer', 'between:-10000,10000'],
            'pos_y' => ['sometimes', 'nullable', 'integer', 'between:-10000,10000'],
        ];
    }
}
