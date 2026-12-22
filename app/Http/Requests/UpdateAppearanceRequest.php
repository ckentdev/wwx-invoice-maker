<?php

namespace App\Http\Requests;

use App\Enums\ThemeBrand;
use App\Enums\ThemeMode;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateAppearanceRequest extends FormRequest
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
            'brand' => ['required', Rule::enum(ThemeBrand::class)],
            'custom_color' => ['nullable', 'required_if:brand,custom', 'string', 'hex_color', 'size:7'],
            'mode' => ['required', Rule::enum(ThemeMode::class)],
        ];
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'custom_color.required_if' => 'Pick a custom color.',
            'custom_color.size' => 'Use a six-digit hex color such as #4F46E5.',
        ];
    }
}
