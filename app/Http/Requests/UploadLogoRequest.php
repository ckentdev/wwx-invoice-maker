<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UploadLogoRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request. The file's real content is checked again by the
     * uploader, which re-encodes or sanitizes it.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'logo' => ['required', 'file', 'max:'.config('invoices.logo_max_kilobytes'), 'mimes:png,jpg,jpeg,svg', 'extensions:png,jpg,jpeg,svg'],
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
            'logo.max' => 'The logo must be 2 MB or smaller.',
            'logo.mimes' => 'The logo must be a PNG, JPG or SVG image.',
            'logo.extensions' => 'The logo must be a PNG, JPG or SVG image.',
        ];
    }
}
