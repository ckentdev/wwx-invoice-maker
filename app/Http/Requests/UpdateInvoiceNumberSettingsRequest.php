<?php

namespace App\Http\Requests;

use App\Enums\NumberResetPeriod;
use App\Enums\NumberSegment;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateInvoiceNumberSettingsRequest extends FormRequest
{
    /**
     * Characters allowed in a prefix or suffix: letters, digits and a few separators.
     */
    public const AFFIX_PATTERN = '/^[A-Za-z0-9#\/._-]*$/';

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
            ...self::formatRules('required'),
            'next_number' => ['sometimes', 'integer', 'min:1', 'max:999999999999'],
        ];
    }

    /**
     * The numbering format fields, shared with the preview request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public static function formatRules(string $presence): array
    {
        return [
            'prefix' => [$presence === 'required' ? 'present' : 'sometimes', 'nullable', 'string', 'max:20', 'regex:'.self::AFFIX_PATTERN],
            'separator' => [$presence === 'required' ? 'present' : 'sometimes', 'nullable', Rule::in(['', '-', '/', '.', '_'])],
            'segment' => [$presence, Rule::enum(NumberSegment::class)],
            'padding_length' => [$presence, 'integer', 'between:1,10'],
            'suffix' => ['sometimes', 'nullable', 'string', 'max:20', 'regex:'.self::AFFIX_PATTERN],
            'reset_period' => [$presence, Rule::enum(NumberResetPeriod::class)],
            'start_number' => [$presence, 'integer', 'min:1', 'max:999999999999'],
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
            'prefix.regex' => 'Use letters, numbers and # / . _ - only.',
            'suffix.regex' => 'Use letters, numbers and # / . _ - only.',
        ];
    }
}
